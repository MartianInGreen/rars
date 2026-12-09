RARS -- RISC-V Assembler and Runtime Simulator
----------------------------------------------

RARS, the RISC-V Assembler, Simulator, and Runtime, will assemble and simulate
the execution of RISC-V assembly language programs. Its primary goal is to be
an effective development environment for people getting started with RISC-V. 

## Features

  - RISC-V IMFDN Base (riscv32 and riscv64)
  - Several system calls that match behaviour from MARS or SPIKE.
  - Support for debugging using breakpoints and/or `ebreak`
  - Side by side comparison from pseudo-instruction to machine code with
    intermediate steps
  - Multifile assembly using either files open or a directory

## Web UI

RARS also ships a modern browser front end (React + shadcn/ui) on top of the same Java simulator, so programs
run on the exact same engine as the desktop app.

![Screenshot of the web UI](screenshot.png)

```
./run-web.sh                      # builds rars.jar and web/dist if needed, then serves http://127.0.0.1:8080
./run-web.sh --port 9000
./run-web.sh --host 0.0.0.0 --allow-host my-host.example.com   # behind a reverse proxy / public URL
```

Features:

  - Syntax-highlighted editor with error markers, breakpoints, example programs, open/save, light and dark theme
  - Assemble / run / step / step back / pause / stop / reset
  - Register views (integer, float, CSR) and memory view with change highlighting
  - Execute tab with addresses, machine code, basic (expanded) instructions and the original source
  - Interactive console for the read syscalls
  - RV32/RV64 and assembler settings
  - Built-in Help: quick start, debugging guide, searchable instruction, directive and syscall reference, bundled docs and an About page

Shortcuts: F3 assemble, F5 run, F6 reset, F7 step, F8 step back, F9 pause, F10 stop.

The server binds to localhost only by default. Programs can use the file syscalls, so do not expose it to
untrusted users. When served under another hostname, pass it with `--allow-host` (the server rejects requests whose
`Origin` does not match). Requires Java 11+ and Node 20+ (for building the UI). For UI development run
`cd web && npm run dev` (proxies `/api` to a server on port 8080).

## Documentation

Documentation for supported [instructions](https://github.com/TheThirdOne/rars/wiki/Supported-Instructions), [system calls](https://github.com/TheThirdOne/rars/wiki/Environment-Calls), [assembler directives](https://github.com/TheThirdOne/rars/wiki/Assembler-Directives) and more can be found on the [wiki](https://github.com/TheThirdOne/rars/wiki). Documentation included in the download can be accessed via the help menu. 

## Download

RARS is distributed as an executable jar. You will need at least Java 8 to run it. 

The latest stable release can be found [here](https://github.com/TheThirdOne/rars/releases/latest), a release with the latest developments can be found on the [continuous release](https://github.com/TheThirdOne/rars/releases/tag/continuous), and the [releases page](https://github.com/TheThirdOne/rars/releases) contains all previous stable releases with patch notes.

Alternatively, if you wish to make your own jar and/or modify the code, you
should clone the repo with `git clone https://github.com/TheThirdOne/rars --recursive`.
Running the script `./build-jar.sh` on a Unix system will build `rars.jar`.

## Changes from MARS 4.5

RARS was built on MARS 4.5 and owes a lot to the development of MARS; its
important to note what are new developments and what come straight from MARS.
Besides moving from supporting MIPS to RISC-V and the associated small changes,
there are several general changes worth noting.

  - Instructions can now be hot-loaded like Tools. If you want to support an additional extension to the RISC-V instruction set. the .class files just need to be added to the right folder
  - ScreenMagnifier, MARS Bot, Intro to Tools, Scavenger Hunt, and MARS Xray were removed from the included tools. ScreenMagnifier, MARS Bot, Intro to Tools, and Scavenger Hunt were removed because they provide little benefit. And MARS Xray was removed because it is not set up to work with RISC-V, however if someone ports it, it could be merged in.
  - Removed delayed branching
  - Removed the print feature
  - Added a testing framework to verify compatibility with the RISC-V specification
  - Significant internal restructuring and refactoring.
