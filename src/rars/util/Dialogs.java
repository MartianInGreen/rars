package rars.util;

import javax.swing.JOptionPane;

/**
 * Indirection layer for the dialog based system calls (MessageDialog, InputDialog, ConfirmDialog).
 * The default handler shows normal Swing dialogs; a host without a display (such as the web server)
 * can install its own {@link Handler}.
 */
public class Dialogs {
    public static final int ERROR_MESSAGE = JOptionPane.ERROR_MESSAGE;
    public static final int INFORMATION_MESSAGE = JOptionPane.INFORMATION_MESSAGE;
    public static final int WARNING_MESSAGE = JOptionPane.WARNING_MESSAGE;
    public static final int QUESTION_MESSAGE = JOptionPane.QUESTION_MESSAGE;
    public static final int PLAIN_MESSAGE = JOptionPane.PLAIN_MESSAGE;
    public static final int CLOSED_OPTION = JOptionPane.CLOSED_OPTION;
    public static final int CANCEL_OPTION = JOptionPane.CANCEL_OPTION;

    public interface Handler {
        void message(String message, int type);

        /** @return the entered text, or null if the dialog was cancelled */
        String input(String message);

        /** @return 0 = yes, 1 = no, 2 = cancel */
        int confirm(String message);
    }

    private static final Handler SWING = new Handler() {
        public void message(String message, int type) {
            JOptionPane.showMessageDialog(null, message, null, type);
        }

        public String input(String message) {
            return JOptionPane.showInputDialog(message);
        }

        public int confirm(String message) {
            return JOptionPane.showConfirmDialog(null, message);
        }
    };

    private static volatile Handler handler = SWING;

    public static void setHandler(Handler h) {
        handler = h == null ? SWING : h;
    }

    // Signatures mirror the JOptionPane methods the syscalls used before.
    public static void showMessageDialog(Object parent, Object message, String title, int type) {
        handler.message(String.valueOf(message), type);
    }

    public static String showInputDialog(Object message) {
        return handler.input(String.valueOf(message));
    }

    public static int showConfirmDialog(Object parent, Object message) {
        return handler.confirm(String.valueOf(message));
    }
}
