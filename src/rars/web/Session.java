package rars.web;

import rars.*;
import rars.assembler.Symbol;
import rars.riscv.AbstractSyscall;
import rars.riscv.Instruction;
import rars.riscv.InstructionSet;
import rars.riscv.SyscallLoader;
import rars.riscv.hardware.*;
import rars.simulator.ProgramArgumentList;
import rars.simulator.Simulator;
import rars.simulator.SimulatorNotice;
import rars.util.Binary;
import rars.util.Dialogs;
import rars.util.SystemIO;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * One assemble/simulate session. RARS keeps its machine state in static singletons, so the web
 * server owns exactly one Session; all public methods are synchronized on {@code lock}.
 */
public class Session implements Observer {
    public enum Status { EMPTY, READY, RUNNING, PAUSED, TERMINATED }

    private static final int MAX_CONSOLE_CHARS = 4_000_000;

    private final Object lock = new Object();

    // options
    private boolean rv64 = false;
    private boolean pseudo = true;
    private boolean startAtMain = false;
    private boolean selfModifying = false;
    private boolean warningsAreErrors = false;

    // assembled program
    private RISCVprogram code;
    private Memory assembled = new Memory();
    private Memory simulation = new Memory();
    private int startPC;
    private List<ProgramStatement> listing = new ArrayList<>();
    private Set<Integer> instructionAddresses = new HashSet<>();

    // run state
    private Status status = Status.EMPTY;
    private String stopReason = null;       // BREAKPOINT, MAX_STEPS, NORMAL_TERMINATION, ...
    private String errorMessage = null;
    private int exitCode = 0;
    private boolean stopRequested = false;
    private long stateVersion = 0;

    // console
    private final List<String[]> console = new ArrayList<>(); // {stream, text}
    private long consoleChars = 0;
    private BlockingInput stdin;
    private SystemIO.Data fds;

    private final Simulator sim = Simulator.getInstance();

    public Session() {
        Globals.initialize();
        sim.addObserver(this);
        Dialogs.setHandler(new WebDialogs());
        applyIsa();
    }

    // ------------------------------------------------------------------ options
    public void setOptions(Map<String, Object> o) {
        synchronized (lock) {
            if (status == Status.RUNNING) throw new IllegalStateException("Stop the program before changing settings");
            if (o.containsKey("rv64")) rv64 = Boolean.TRUE.equals(o.get("rv64"));
            if (o.containsKey("pseudo")) pseudo = Boolean.TRUE.equals(o.get("pseudo"));
            if (o.containsKey("startAtMain")) startAtMain = Boolean.TRUE.equals(o.get("startAtMain"));
            if (o.containsKey("selfModifying")) selfModifying = Boolean.TRUE.equals(o.get("selfModifying"));
            if (o.containsKey("warningsAreErrors")) warningsAreErrors = Boolean.TRUE.equals(o.get("warningsAreErrors"));
            applyIsa();
        }
    }

    private void applyIsa() {
        Globals.getSettings().setBooleanSettingNonPersistent(Settings.Bool.RV64_ENABLED, rv64);
        Globals.getSettings().setBooleanSettingNonPersistent(Settings.Bool.SELF_MODIFYING_CODE_ENABLED, selfModifying);
        InstructionSet.rv64 = rv64;
        Globals.instructionSet.populate();
    }

    private Map<String, Object> optionsJson() {
        return Json.obj("rv64", rv64, "pseudo", pseudo, "startAtMain", startAtMain,
                "selfModifying", selfModifying, "warningsAreErrors", warningsAreErrors);
    }

    // ------------------------------------------------------------------ assemble
    public Map<String, Object> assemble(String source) {
        synchronized (lock) {
            haltSimulation();
            applyIsa();

            List<Object> messages = new ArrayList<>();
            boolean ok = true;

            RISCVprogram prog = new RISCVprogram();
            Memory previous = Memory.swapInstance(assembled);
            try {
                prog.fromString(source);
                prog.tokenize();
                ArrayList<RISCVprogram> programs = new ArrayList<>();
                programs.add(prog);
                ErrorList warnings = prog.assemble(programs, pseudo, warningsAreErrors);
                addMessages(messages, warnings);
            } catch (AssemblyException e) {
                ok = false;
                addMessages(messages, e.errors());
            } catch (Exception e) {
                ok = false;
                messages.add(Json.obj("line", 0, "column", 0, "warning", false,
                        "message", "Internal error: " + e));
            } finally {
                Memory.swapInstance(previous);
            }

            if (!ok) {
                // keep any previously assembled program running state intact? No: report failure.
                status = Status.EMPTY;
                listing = new ArrayList<>();
                code = null;
                stateVersion++;
                return Json.obj("ok", false, "messages", messages, "options", optionsJson());
            }

            code = prog;
            Globals.program = prog;
            RegisterFile.initializeProgramCounter(startAtMain);
            startPC = RegisterFile.getProgramCounter();
            listing = new ArrayList<>(prog.getMachineList());
            instructionAddresses.clear();
            for (ProgramStatement ps : listing) instructionAddresses.add(ps.getAddress());
            setup();
            return Json.obj("ok", true, "messages", messages, "options", optionsJson(),
                    "listing", listingJson(), "labels", labelsJson(), "layout", layoutJson(),
                    "state", stateJson(0));
        }
    }

    private void addMessages(List<Object> out, ErrorList list) {
        if (list == null) return;
        for (ErrorMessage m : list.getErrorMessages()) {
            out.add(Json.obj("line", m.getLine(), "column", m.getPosition(), "warning", m.isWarning(),
                    "file", m.getFilename(), "message", m.getMessage()));
        }
    }

    /** Resets machine state to the start of the assembled program. */
    private void setup() {
        RegisterFile.resetRegisters();
        FloatingPointRegisterFile.resetRegisters();
        ControlAndStatusRegisterFile.resetRegisters();
        InterruptController.reset();
        RegisterFile.initializeProgramCounter(startPC);
        Globals.exitCode = 0;
        exitCode = 0;

        simulation.copyFrom(assembled);
        Memory.swapInstance(simulation);
        new ProgramArgumentList(new ArrayList<>()).storeProgramArguments();

        console.clear();
        consoleChars = 0;
        if (stdin != null) stdin.close();
        stdin = new BlockingInput();
        fds = new SystemIO.Data(true);
        ConsoleStream out = new ConsoleStream("stdout");
        ConsoleStream err = new ConsoleStream("stderr");
        fds.streams[0] = stdin;
        fds.streams[1] = out;
        fds.streams[2] = err;
        fds.inputReader = new BufferedReader(new InputStreamReader(stdin, StandardCharsets.UTF_8));
        fds.outputWriter = new BufferedWriter(new OutputStreamWriter(out, StandardCharsets.UTF_8));
        fds.errorWriter = new BufferedWriter(new OutputStreamWriter(err, StandardCharsets.UTF_8));
        SystemIO.swapData(fds);

        if (code != null && code.getBackStepper() != null) code.getBackStepper().setEnabled(true);
        status = Status.READY;
        stopReason = null;
        errorMessage = null;
        stopRequested = false;
        stateVersion++;
    }

    public Map<String, Object> reset() {
        synchronized (lock) {
            if (code == null) return stateJson(0);
            haltSimulation();
            setup();
            return stateJson(0);
        }
    }

    // ------------------------------------------------------------------ execution
    /** Starts running; returns after the program stops, pauses, or {@code waitMs} elapses. */
    public Map<String, Object> run(int[] breakpoints, int maxSteps, long waitMs, long since) {
        startSimulation(breakpoints, maxSteps, false);
        return awaitAndState(waitMs, since);
    }

    public Map<String, Object> step(int count, long waitMs, long since) {
        startSimulation(null, Math.max(1, count), true);
        return awaitAndState(waitMs, since);
    }

    private void startSimulation(int[] breakpoints, int maxSteps, boolean stepping) {
        synchronized (lock) {
            requireProgram();
            if (status == Status.RUNNING) throw new IllegalStateException("Program is already running");
            if (status == Status.TERMINATED) throw new IllegalStateException("Program has terminated; reset to run again");
            // Back-stepping stores undo data for every write, so only record it while stepping.
            if (code.getBackStepper() != null) code.getBackStepper().setEnabled(stepping);
            status = Status.RUNNING;
            stopReason = null;
            errorMessage = null;
            stopRequested = false;
            stateVersion++;
            Memory.swapInstance(simulation);
            SystemIO.swapData(fds);
            sim.startSimulation(RegisterFile.getProgramCounter(), maxSteps <= 0 ? -1 : maxSteps,
                    breakpoints == null ? null : breakpoints.clone());
        }
    }

    private Map<String, Object> awaitAndState(long waitMs, long since) {
        long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(waitMs);
        synchronized (lock) {
            while (status == Status.RUNNING && !stdin.isWaiting()) {
                long left = TimeUnit.NANOSECONDS.toMillis(deadline - System.nanoTime());
                if (left <= 0) break;
                try {
                    lock.wait(Math.min(left, 25));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
            return stateJson(since);
        }
    }

    public Map<String, Object> pause() {
        synchronized (lock) {
            if (status == Status.RUNNING) {
                sim.pauseExecution();
                // blocked on input? release it so the run loop can notice the stop flag
                stdin.interruptWait();
            }
        }
        return awaitAndState(1500, 0);
    }

    public Map<String, Object> stop() {
        synchronized (lock) {
            if (status == Status.RUNNING) {
                stopRequested = true;
                sim.stopExecution();
                stdin.close();
            }
        }
        synchronized (lock) {
            long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
            while (status == Status.RUNNING && System.nanoTime() < end) {
                try { lock.wait(20); } catch (InterruptedException e) { break; }
            }
            if (code != null) setup();
            return stateJson(0);
        }
    }

    public Map<String, Object> stepBack() {
        synchronized (lock) {
            requireProgram();
            if (status == Status.RUNNING) throw new IllegalStateException("Pause the program first");
            rars.simulator.BackStepper bs = code.getBackStepper();
            if (bs == null || bs.empty()) throw new IllegalStateException("Nothing to step back to");
            Memory.swapInstance(simulation);
            SystemIO.swapData(fds);
            bs.setEnabled(true);
            bs.backStep();
            status = Status.PAUSED;
            stopReason = null;
            errorMessage = null;
            stateVersion++;
            return stateJson(0);
        }
    }

    private void haltSimulation() {
        if (status == Status.RUNNING) {
            stopRequested = true;
            sim.stopExecution();
            if (stdin != null) stdin.close();
            long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
            while (status == Status.RUNNING && System.nanoTime() < end) {
                try { lock.wait(20); } catch (InterruptedException e) { break; }
            }
        }
    }

    private void requireProgram() {
        if (code == null) throw new IllegalStateException("Assemble a program first");
    }

    /** Called on the simulator thread. */
    @Override
    public void update(Observable o, Object arg) {
        if (!(arg instanceof SimulatorNotice)) return;
        SimulatorNotice n = (SimulatorNotice) arg;
        if (n.getAction() != SimulatorNotice.SIMULATOR_STOP) return;
        synchronized (lock) {
            Simulator.Reason reason = n.getReason();
            stopReason = reason == null ? null : reason.name();
            SimulationException se = n.getException();
            exitCode = Globals.exitCode;
            if (se != null && !stopRequested) {
                errorMessage = se.getMessage();
                status = Status.TERMINATED;
            } else if (n.getDone()) {
                status = Status.TERMINATED;
            } else {
                status = Status.PAUSED;
            }
            stateVersion++;
            lock.notifyAll();
        }
    }

    // ------------------------------------------------------------------ console input
    public Map<String, Object> sendInput(String text, long since) {
        synchronized (lock) {
            if (stdin == null) throw new IllegalStateException("No program loaded");
            stdin.feed(text);
            appendConsole("stdin", text);
        }
        // give the simulator a moment to consume it and run on
        return awaitAndState(150, since);
    }

    private void appendConsole(String stream, String text) {
        if (text.isEmpty()) return;
        synchronized (lock) {
            if (consoleChars > MAX_CONSOLE_CHARS) return;
            console.add(new String[]{stream, text});
            consoleChars += text.length();
            if (consoleChars > MAX_CONSOLE_CHARS) {
                console.add(new String[]{"system", "\n[output truncated]\n"});
            }
            stateVersion++;
        }
    }

    // ------------------------------------------------------------------ JSON views
    public Map<String, Object> state(long since) {
        synchronized (lock) {
            return stateJson(since);
        }
    }

    private Map<String, Object> stateJson(long since) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", status.name());
        m.put("stopReason", stopReason);
        m.put("error", errorMessage);
        m.put("exitCode", exitCode);
        m.put("awaitingInput", status == Status.RUNNING && stdin != null && stdin.isWaiting());
        m.put("version", stateVersion);
        m.put("rv64", rv64);
        m.put("canStepBack", code != null && code.getBackStepper() != null && !code.getBackStepper().empty()
                && status != Status.RUNNING);

        if (code == null) {
            m.put("pc", "0");
            m.put("registers", new ArrayList<>());
            m.put("fregisters", new ArrayList<>());
            m.put("csrs", new ArrayList<>());
        } else {
            boolean locked = tryLockMachine();
            try {
                m.put("pc", Integer.toUnsignedString(RegisterFile.getProgramCounter()));
                List<Object> regs = new ArrayList<>();
                for (Register r : RegisterFile.getRegisters()) {
                    regs.add(Json.obj("n", r.getNumber(), "name", r.getName(), "v", Long.toString(r.getValueNoNotify())));
                }
                m.put("registers", regs);
                List<Object> fregs = new ArrayList<>();
                for (Register r : FloatingPointRegisterFile.getRegisters()) {
                    fregs.add(Json.obj("n", r.getNumber(), "name", r.getName(), "v", Long.toString(r.getValueNoNotify())));
                }
                m.put("fregisters", fregs);
                List<Object> csrs = new ArrayList<>();
                for (Register r : ControlAndStatusRegisterFile.getRegisters()) {
                    csrs.add(Json.obj("n", r.getNumber(), "name", r.getName(), "v", Long.toString(r.getValueNoNotify())));
                }
                m.put("csrs", csrs);
            } finally {
                if (locked) Globals.memoryAndRegistersLock.unlock();
            }
        }

        // console delta
        int from = (int) Math.max(0, Math.min(since, console.size()));
        List<Object> chunks = new ArrayList<>();
        for (int i = from; i < console.size(); i++) {
            chunks.add(Json.obj("stream", console.get(i)[0], "text", console.get(i)[1]));
        }
        m.put("console", chunks);
        m.put("consoleSize", console.size());
        return m;
    }

    /**
     * The simulator holds this lock for the whole instruction, including a blocking read of console input.
     * Never wait long for it: a slightly torn snapshot is better than a frozen UI.
     */
    private boolean tryLockMachine() {
        try {
            return Globals.memoryAndRegistersLock.tryLock(30, TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private List<Object> listingJson() {
        List<Object> out = new ArrayList<>();
        for (ProgramStatement ps : listing) {
            out.add(Json.obj(
                    "address", Integer.toUnsignedString(ps.getAddress()),
                    "code", Integer.toUnsignedString(ps.getBinaryStatement()),
                    "basic", ps.getPrintableBasicAssemblyStatement(),
                    "source", ps.getSource() == null ? "" : ps.getSource(),
                    "line", ps.getSourceLine()));
        }
        return out;
    }

    private List<Object> labelsJson() {
        List<Object> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        List<Symbol> all = new ArrayList<>();
        if (code != null && code.getLocalSymbolTable() != null) all.addAll(code.getLocalSymbolTable().getAllSymbols());
        if (Globals.symbolTable != null) all.addAll(Globals.symbolTable.getAllSymbols());
        for (Symbol s : all) {
            if (!seen.add(s.getName())) continue;
            out.add(Json.obj("name", s.getName(), "address", Integer.toUnsignedString(s.getAddress()),
                    "data", s.getType()));
        }
        return out;
    }

    private Map<String, Object> layoutJson() {
        return Json.obj(
                "text", Integer.toUnsignedString(Memory.textBaseAddress),
                "data", Integer.toUnsignedString(Memory.dataBaseAddress),
                "externBase", Integer.toUnsignedString(Memory.externBaseAddress),
                "heap", Integer.toUnsignedString(Memory.heapBaseAddress),
                "gp", Integer.toUnsignedString(Memory.globalPointer),
                "sp", Integer.toUnsignedString(Memory.stackPointer),
                "stackBase", Integer.toUnsignedString(Memory.stackBaseAddress),
                "kernel", Integer.toUnsignedString(Memory.kernelBaseAddress),
                "mmio", Integer.toUnsignedString(Memory.memoryMapBaseAddress));
    }

    /** Reads {@code words} 32-bit words starting at the (word-aligned) address. Null entries are unmapped. */
    public Map<String, Object> memory(long address, int words) {
        synchronized (lock) {
            words = Math.max(1, Math.min(words, 4096));
            int start = (int) (address & 0xFFFFFFFCL);
            List<Object> data = new ArrayList<>(words);
            if (code == null) {
                for (int i = 0; i < words; i++) data.add(null);
            } else {
                boolean locked = tryLockMachine();
                try {
                    for (int i = 0; i < words; i++) {
                        try {
                            // the raw read avoids notifying observers and works in the text segment too
                            Integer w = simulation.getRawWordOrNull(start + 4 * i);
                            data.add(w == null ? Integer.valueOf(0) : Long.valueOf(w & 0xFFFFFFFFL));
                        } catch (AddressErrorException e) {
                            data.add(null);
                        }
                    }
                } finally {
                    if (locked) Globals.memoryAndRegistersLock.unlock();
                }
            }
            return Json.obj("address", Integer.toUnsignedString(start), "words", data);
        }
    }

    /** Static reference data: instruction set and syscalls. */
    public Map<String, Object> reference() {
        synchronized (lock) {
            List<Object> ins = new ArrayList<>();
            for (Instruction i : Globals.instructionSet.getInstructionList()) {
                ins.add(Json.obj("name", i.getName(), "format", i.getExampleFormat(),
                        "description", i.getDescription(),
                        "kind", i instanceof rars.riscv.ExtendedInstruction ? "pseudo" : "basic"));
            }
            List<Object> sys = new ArrayList<>();
            for (AbstractSyscall s : SyscallLoader.getSyscallList()) {
                sys.add(Json.obj("number", s.getNumber(), "name", s.getName(), "description", s.getDescription(),
                        "inputs", s.getInputs(), "outputs", s.getOutputs()));
            }
            List<Object> dirs = new ArrayList<>();
            for (rars.assembler.Directives d : rars.assembler.Directives.getDirectiveList()) {
                dirs.add(Json.obj("name", d.toString(), "description", d.getDescription()));
            }
            return Json.obj("instructions", ins, "syscalls", sys, "directives", dirs);
        }
    }

    public Map<String, Object> info() {
        synchronized (lock) {
            return Json.obj("version", Globals.version, "options", optionsJson(), "layout", layoutJson());
        }
    }

    // ------------------------------------------------------------------ I/O plumbing
    /** Blocking stdin fed by the browser. */
    private final class BlockingInput extends InputStream {
        private final Deque<Byte> buf = new ArrayDeque<>();
        private boolean closed = false;
        private boolean interrupted = false;
        private volatile boolean waiting = false;

        boolean isWaiting() { return waiting; }

        synchronized void feed(String text) {
            for (byte b : text.getBytes(StandardCharsets.UTF_8)) buf.add(b);
            waiting = false; // the reader is about to wake up; do not report a stale prompt
            notifyAll();
        }

        @Override
        public synchronized void close() {
            closed = true;
            notifyAll();
        }

        synchronized void interruptWait() {
            interrupted = true;
            notifyAll();
        }

        @Override
        public synchronized int read() throws IOException {
            byte[] one = new byte[1];
            int n = read(one, 0, 1);
            return n <= 0 ? -1 : one[0] & 0xFF;
        }

        @Override
        public synchronized int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            try {
                while (buf.isEmpty()) {
                    if (closed) return -1;
                    if (interrupted) {
                        interrupted = false;
                        return -1;
                    }
                    setWaiting(true);
                    wait();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return -1;
            } finally {
                setWaiting(false);
            }
            int n = 0;
            while (n < len && !buf.isEmpty()) b[off + n++] = buf.poll();
            return n;
        }

        private void setWaiting(boolean w) {
            if (waiting != w) {
                waiting = w;
                // lock ordering: session lock is never held while waiting on this monitor
                new Thread(() -> {
                    synchronized (lock) {
                        stateVersion++;
                        lock.notifyAll();
                    }
                }).start();
            }
        }
    }

    /** Collects program output and decodes it as UTF-8, tolerating multi-byte sequences split across writes. */
    private final class ConsoleStream extends OutputStream {
        private final String stream;
        private final CharsetDecoder dec = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPLACE).onUnmappableCharacter(CodingErrorAction.REPLACE);
        private ByteBuffer pending = ByteBuffer.allocate(0);
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();

        ConsoleStream(String stream) { this.stream = stream; }

        @Override
        public synchronized void write(int b) { bytes.write(b); }

        @Override
        public synchronized void write(byte[] b, int off, int len) { bytes.write(b, off, len); }

        @Override
        public synchronized void flush() {
            if (bytes.size() == 0) return;
            byte[] fresh = bytes.toByteArray();
            bytes.reset();
            ByteBuffer in = ByteBuffer.allocate(pending.remaining() + fresh.length);
            in.put(pending).put(fresh).flip();
            CharBuffer out = CharBuffer.allocate(in.remaining() + 1);
            dec.reset();
            dec.decode(in, out, false);
            pending = ByteBuffer.allocate(in.remaining()).put(in);
            pending.flip();
            out.flip();
            if (out.length() > 0) appendConsole(stream, out.toString());
        }
    }

    /** Routes the dialog syscalls to the console instead of Swing. */
    private final class WebDialogs implements Dialogs.Handler {
        @Override
        public void message(String message, int type) {
            appendConsole("system", "[dialog] " + message + "\n");
        }

        @Override
        public String input(String message) {
            appendConsole("system", "[input] " + message + "\n");
            try {
                BufferedReader r = fds.inputReader;
                return r.readLine();
            } catch (IOException e) {
                return null;
            }
        }

        @Override
        public int confirm(String message) {
            appendConsole("system", "[confirm] " + message + " (type yes / no / cancel)\n");
            try {
                String line = fds.inputReader.readLine();
                if (line == null) return 2;
                line = line.trim().toLowerCase(Locale.ROOT);
                if (line.startsWith("y")) return 0;
                if (line.startsWith("n")) return 1;
                return 2;
            } catch (IOException e) {
                return 2;
            }
        }
    }
}
