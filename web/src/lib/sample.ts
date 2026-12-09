export const SAMPLE_PROGRAM = `# Welcome to RARS on the web!
# Assemble with F3, run with F5, single-step with F7.
# Click in the gutter to toggle a breakpoint.

.data
prompt:  .asciz "How many Fibonacci numbers? "
sep:     .asciz ", "
nl:      .asciz "\\n"

.text
main:
    la    a0, prompt
    li    a7, 4              # PrintString
    ecall

    li    a7, 5              # ReadInt
    ecall
    mv    s0, a0             # s0 = count

    li    s1, 0              # a = 0
    li    s2, 1              # b = 1
loop:
    blez  s0, done
    mv    a0, s1
    li    a7, 1              # PrintInt
    ecall

    la    a0, sep
    li    a7, 4
    ecall

    add   t0, s1, s2         # next = a + b
    mv    s1, s2
    mv    s2, t0
    addi  s0, s0, -1
    j     loop

done:
    la    a0, nl
    li    a7, 4
    ecall
    li    a7, 10             # Exit
    ecall
`
