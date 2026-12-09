# RARS Web

**A modern browser UI for [RARS](https://github.com/TheThirdOne/rars), the RISC-V Assembler and Runtime Simulator.**

RARS assembles and simulates RISC-V assembly programs, with the goal of being an effective environment for people
getting started with RISC-V. This fork keeps the original Java simulation engine untouched and adds a React +
[shadcn/ui](https://ui.shadcn.com) front end that talks to it over a small local HTTP API. Programs run on exactly the
same engine as the desktop app, but you use it from a browser tab.

![Screenshot of the web UI](screenshot.png)

## Quick start

Requirements: Java 11+, and Node 20+ (only to build the UI the first time).

```bash
git clone https://github.com/MartianInGreen/rars --recursive
cd rars
./run-web.sh          # builds rars.jar and web/dist if needed, then serves http://127.0.0.1:8080
```

Options (all optional):

```bash
./run-web.sh --port 9000
./run-web.sh --host 0.0.0.0 --allow-host my-host.example.com   # behind a reverse proxy / public URL
```

| Flag | Meaning |
| --- | --- |
| `--port N` | Port to listen on (default 8080) |
| `--host H` | Address to bind (default `127.0.0.1`) |
| `--allow-host HOST` | Accept requests whose `Origin` is this public hostname; repeatable |
| `--static DIR` | Directory with the built UI (default `web/dist`) |
| `--examples DIR` | Directory with example programs (default `examples`) |

> **Security:** programs can use the file syscalls, so the simulator can read and write files on the machine it runs on.
> The server binds to localhost by default and rejects cross-origin requests. Do not expose it to people you do not trust.

## Features

  - Syntax-highlighted editor with error markers, breakpoints, example programs, open/save, light and dark theme
  - Assemble, run, step, step back (undo), pause, stop and reset
  - Register views (integer, float, CSR) and a memory view, with change highlighting
  - Execute tab showing addresses, machine code, expanded basic instructions and the original source side by side
  - Interactive console for the read syscalls
  - RV32 / RV64 and assembler settings
  - Built-in Help: quick start, debugging guide, searchable instruction, directive and syscall reference,
    the original RARS docs and an About page

Shortcuts: `F3` assemble, `F5` run, `F6` reset, `F7` step, `F8` step back, `F9` pause, `F10` stop.

The simulator itself supports RISC-V IMFDN (riscv32 and riscv64), several system calls that match behaviour from MARS
or SPIKE, debugging with breakpoints and/or `ebreak`, pseudo-instruction to machine code comparison, and multifile
assembly.

## How it works

```
 browser (React, web/)  <--HTTP/JSON-->  rars.web.WebServer (src/rars/web/)  -->  RARS simulator (src/rars/)
```

  - `src/rars/web/` is a small server (`WebServer`, `Session`, `Json`) built on the JDK's `com.sun.net.httpserver`, with
    no extra dependencies. It owns one simulator session and serves the built UI as static files.
  - `web/` is the front end: Vite, React, TypeScript, Tailwind and shadcn/ui.
  - The API lives under `/api`: `info`, `reference`, `help/<topic>`, `examples`, `options`, `assemble`, `run`, `step`,
    `back`, `pause`, `stop`, `reset`, `state`, `memory` and `input`.

## Development

```bash
./build-jar.sh                     # build rars.jar
java -Djava.awt.headless=true -cp rars.jar rars.web.WebServer   # API on :8080

cd web
npm install
npm run dev                        # UI with hot reload; proxies /api to :8080
npm run build                      # production build into web/dist
```

The Java tests run with `./test.sh`.

## Using the original desktop app

The classic Swing app is still part of this repository. Build `rars.jar` with `./build-jar.sh` and run
`java -jar rars.jar`, or download a release from the [upstream project](https://github.com/TheThirdOne/rars/releases).
Documentation for [instructions](https://github.com/TheThirdOne/rars/wiki/Supported-Instructions),
[system calls](https://github.com/TheThirdOne/rars/wiki/Environment-Calls) and
[assembler directives](https://github.com/TheThirdOne/rars/wiki/Assembler-Directives) is on the upstream
[wiki](https://github.com/TheThirdOne/rars/wiki), and is also available in the web UI under Help.

## Credits and license

RARS is developed by Benjamin Landers and contributors, and is based on MARS by Pete Sanderson and Kenneth Vollmar.
The web UI is an addition on top of that work. See `License.txt` (MIT).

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
