package rars.web;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.*;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/**
 * HTTP front end for the RARS simulator. Serves the React app (static files) and a small JSON API.
 *
 * <pre>java -Djava.awt.headless=true -cp build rars.web.WebServer [--port 8080] [--host 127.0.0.1]
 *      [--static web/dist] [--examples examples]</pre>
 */
public class WebServer {
    private final Session session = new Session();
    private final Path staticDir;
    private final Path examplesDir;
    private final Set<String> allowedHosts = new HashSet<>();
    private final boolean checkHost;

    WebServer(Path staticDir, Path examplesDir, String bindHost) {
        this.staticDir = staticDir;
        this.examplesDir = examplesDir;
        boolean loopback = bindHost.equals("127.0.0.1") || bindHost.equals("localhost") || bindHost.equals("::1");
        this.checkHost = loopback;
        allowedHosts.addAll(Arrays.asList("localhost", "127.0.0.1", "[::1]"));
    }

    public static void main(String[] args) throws Exception {
        System.setProperty("java.awt.headless", "true");
        int port = 8080;
        String host = "127.0.0.1";
        String staticPath = "web/dist";
        String examples = "examples";
        List<String> publicHosts = new ArrayList<>();
        for (int i = 0; i < args.length; i++) {
            switch (args[i]) {
                case "--port": port = Integer.parseInt(args[++i]); break;
                case "--host": host = args[++i]; break;
                case "--static": staticPath = args[++i]; break;
                case "--examples": examples = args[++i]; break;
                case "--allow-host": publicHosts.add(args[++i]); break;
                default:
                    System.err.println("Unknown option " + args[i]);
                    System.err.println("Usage: WebServer [--port N] [--host H] [--static DIR] [--examples DIR] [--allow-host HOST[:PORT]]...");
                    System.exit(2);
            }
        }
        WebServer ws = new WebServer(Paths.get(staticPath), Paths.get(examples), host);
        ws.allowedHosts.addAll(publicHosts);
        HttpServer server = HttpServer.create(new InetSocketAddress(host, port), 0);
        server.createContext("/", ws::handle);
        server.setExecutor(Executors.newCachedThreadPool());
        server.start();
        System.out.println("RARS web UI listening on http://" + host + ":" + port + "/");
        if (!host.equals("127.0.0.1") && !host.equals("localhost")) {
            System.out.println("WARNING: the simulator can read and write files on this machine (file syscalls)."
                    + " Do not expose it to untrusted users.");
        }
    }

    // ------------------------------------------------------------------ routing
    private void handle(HttpExchange ex) throws IOException {
        try {
            String path = ex.getRequestURI().getPath();
            if (path.startsWith("/api/")) {
                if (!guard(ex)) return;
                api(ex, path.substring(4));
            } else {
                serveStatic(ex, path);
            }
        } catch (Throwable t) {
            t.printStackTrace();
            try {
                send(ex, 500, Json.obj("error", String.valueOf(t)));
            } catch (Throwable ignored) {
            }
        } finally {
            ex.close();
        }
    }

    /** Defends the local simulator against DNS rebinding and cross-site requests from other web pages. */
    private boolean guard(HttpExchange ex) throws IOException {
        String hostHeader = ex.getRequestHeaders().getFirst("Host");
        if (checkHost) {
            String h = hostHeader == null ? "" : hostHeader.replaceFirst(":\\d+$", "");
            if (!allowedHosts.contains(h)) {
                send(ex, 403, Json.obj("error", "Forbidden host"));
                return false;
            }
        }
        String origin = ex.getRequestHeaders().getFirst("Origin");
        if (origin != null) {
            String originHost = URI.create(origin).getAuthority();
            // behind a reverse proxy (e.g. instabox) the Host header may be rewritten; the proxy's
            // X-Forwarded-Host is trustworthy here since browsers cannot set it cross-site without a preflight
            String fwd = ex.getRequestHeaders().getFirst("X-Forwarded-Host");
            boolean ok = originHost != null && (originHost.equals(hostHeader) || originHost.equals(fwd) || allowedHosts.contains(originHost));
            if (!ok) {
                send(ex, 403, Json.obj("error", "Cross-origin requests are not allowed"));
                return false;
            }
        }
        if (!ex.getRequestMethod().equals("GET")) {
            String ct = ex.getRequestHeaders().getFirst("Content-Type");
            if (ct == null || !ct.toLowerCase(Locale.ROOT).startsWith("application/json")) {
                send(ex, 415, Json.obj("error", "Content-Type must be application/json"));
                return false;
            }
        }
        return true;
    }

    /** Help pages shipped with the simulator (src/help), keyed by the topic name used in the UI. */
    private static final Map<String, String> HELP_TOPICS = new LinkedHashMap<>();
    static {
        String[][] t = {{"intro", "Intro"}, {"ide", "IDE"}, {"debugging", "Debugging"}, {"tools", "Tools"},
                {"command", "Command"}, {"limits", "Limits"}, {"history", "History"},
                {"exceptions", "ExceptionsHelp"}, {"macros", "MacrosHelp"}, {"syscall-notes", "SyscallHelpConclusion"},
                {"bugs", "BugReportingHelp"}, {"acknowledgements", "Acknowledgements"}};
        for (String[] e : t) HELP_TOPICS.put(e[0], e[1] + ".html");
    }

    private static String readHelp(String file) throws IOException {
        try (InputStream in = WebServer.class.getResourceAsStream("/help/" + file)) {
            return in == null ? null : new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private void api(HttpExchange ex, String route) throws IOException {
        String method = ex.getRequestMethod();
        Map<String, String> q = query(ex.getRequestURI().getRawQuery());
        Map<String, Object> body = new LinkedHashMap<>();
        if (!method.equals("GET")) {
            String raw = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            try {
                body = Json.parseObject(raw);
            } catch (RuntimeException e) {
                send(ex, 400, Json.obj("error", "Invalid JSON: " + e.getMessage()));
                return;
            }
        }
        try {
            Object result;
            switch (method + " " + route) {
                case "GET /info": result = session.info(); break;
                case "GET /reference": result = session.reference(); break;
                case "GET /state": result = session.state(longOf(q.get("since"), 0)); break;
                case "GET /memory":
                    result = session.memory(parseAddress(q.get("address")), (int) longOf(q.get("words"), 64));
                    break;
                case "GET /examples": result = listExamples(); break;
                case "POST /options": session.setOptions(body); result = session.info(); break;
                case "POST /assemble": result = session.assemble(str(body.get("source"))); break;
                case "POST /run":
                    result = session.run(intArray(body.get("breakpoints")), (int) longOf(body.get("maxSteps"), -1),
                            longOf(body.get("wait"), 250), longOf(body.get("since"), 0));
                    break;
                case "POST /step":
                    result = session.step((int) longOf(body.get("count"), 1), longOf(body.get("wait"), 1000),
                            longOf(body.get("since"), 0));
                    break;
                case "POST /back": result = session.stepBack(); break;
                case "POST /pause": result = session.pause(); break;
                case "POST /stop": result = session.stop(); break;
                case "POST /reset": result = session.reset(); break;
                case "POST /input": result = session.sendInput(str(body.get("text")), longOf(body.get("since"), 0)); break;
                default:
                    if (method.equals("GET") && route.startsWith("/help/")) {
                        String file = HELP_TOPICS.get(route.substring("/help/".length()));
                        String html = file == null ? null : readHelp(file);
                        if (html == null) {
                            send(ex, 404, Json.obj("error", "No such help topic"));
                            return;
                        }
                        result = Json.obj("html", html);
                        break;
                    }
                    if (method.equals("GET") && route.startsWith("/examples/")) {
                        result = readExample(route.substring("/examples/".length()));
                        if (result == null) {
                            send(ex, 404, Json.obj("error", "No such example"));
                            return;
                        }
                        break;
                    }
                    send(ex, 404, Json.obj("error", "Unknown endpoint " + method + " " + route));
                    return;
            }
            send(ex, 200, result);
        } catch (IllegalStateException | IllegalArgumentException e) {
            send(ex, 409, Json.obj("error", e.getMessage()));
        }
    }

    // ------------------------------------------------------------------ examples
    private List<Object> listExamples() throws IOException {
        List<Object> out = new ArrayList<>();
        if (!Files.isDirectory(examplesDir)) return out;
        try (Stream<Path> s = Files.list(examplesDir)) {
            s.filter(p -> p.toString().endsWith(".s")).sorted().forEach(p ->
                    out.add(p.getFileName().toString()));
        }
        return out;
    }

    private Object readExample(String name) throws IOException {
        if (name.contains("/") || name.contains("\\") || name.contains("..")) return null;
        Path p = examplesDir.resolve(name).normalize();
        if (!p.startsWith(examplesDir.normalize()) || !Files.isRegularFile(p)) return null;
        return Json.obj("name", name, "source", new String(Files.readAllBytes(p), StandardCharsets.UTF_8));
    }

    // ------------------------------------------------------------------ static files
    private void serveStatic(HttpExchange ex, String path) throws IOException {
        if (!ex.getRequestMethod().equals("GET") && !ex.getRequestMethod().equals("HEAD")) {
            send(ex, 405, Json.obj("error", "Method not allowed"));
            return;
        }
        Path root = staticDir.toAbsolutePath().normalize();
        String rel = path.equals("/") ? "index.html" : path.substring(1);
        Path file = root.resolve(rel).normalize();
        if (!file.startsWith(root) || !Files.isRegularFile(file)) {
            file = root.resolve("index.html"); // single page app fallback
        }
        if (!Files.isRegularFile(file)) {
            byte[] msg = ("Web UI not built. Run: cd web && npm install && npm run build\n").getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
            ex.sendResponseHeaders(404, msg.length);
            ex.getResponseBody().write(msg);
            return;
        }
        byte[] data = Files.readAllBytes(file);
        Headers h = ex.getResponseHeaders();
        h.set("Content-Type", contentType(file.getFileName().toString()));
        h.set("Cache-Control", file.toString().contains(File.separator + "assets" + File.separator)
                ? "public, max-age=31536000, immutable" : "no-cache");
        h.set("X-Content-Type-Options", "nosniff");
        ex.sendResponseHeaders(200, ex.getRequestMethod().equals("HEAD") ? -1 : data.length);
        if (!ex.getRequestMethod().equals("HEAD")) ex.getResponseBody().write(data);
    }

    private static String contentType(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html; charset=utf-8";
        if (n.endsWith(".js") || n.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".json")) return "application/json; charset=utf-8";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".ico")) return "image/x-icon";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".woff")) return "font/woff";
        if (n.endsWith(".map")) return "application/json";
        return "application/octet-stream";
    }

    // ------------------------------------------------------------------ helpers
    private static void send(HttpExchange ex, int code, Object json) throws IOException {
        byte[] data = Json.write(json).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(code, data.length);
        ex.getResponseBody().write(data);
    }

    private static Map<String, String> query(String raw) {
        Map<String, String> m = new HashMap<>();
        if (raw == null) return m;
        for (String part : raw.split("&")) {
            int i = part.indexOf('=');
            try {
                String k = java.net.URLDecoder.decode(i < 0 ? part : part.substring(0, i), "UTF-8");
                String v = i < 0 ? "" : java.net.URLDecoder.decode(part.substring(i + 1), "UTF-8");
                m.put(k, v);
            } catch (UnsupportedEncodingException ignored) {
            }
        }
        return m;
    }

    private static String str(Object o) {
        return o == null ? "" : o.toString();
    }

    private static long longOf(Object o, long def) {
        if (o == null) return def;
        if (o instanceof Number) return ((Number) o).longValue();
        try {
            return Long.parseLong(o.toString());
        } catch (NumberFormatException e) {
            return def;
        }
    }

    private static long parseAddress(String s) {
        if (s == null || s.isEmpty()) return 0;
        s = s.trim();
        try {
            if (s.startsWith("0x") || s.startsWith("0X")) return Long.parseLong(s.substring(2), 16);
            return Long.parseLong(s);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Bad address: " + s);
        }
    }

    private static int[] intArray(Object o) {
        if (!(o instanceof List)) return null;
        List<?> l = (List<?>) o;
        int[] a = new int[l.size()];
        for (int i = 0; i < a.length; i++) {
            Object x = l.get(i);
            // addresses are sent as unsigned decimal strings or numbers
            a[i] = (int) longOf(x, 0);
        }
        return a;
    }
}
