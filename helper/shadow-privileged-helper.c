// Privileged helper for Shadow — runs as root via SMJobBless.
// Kills named processes on demand over XPC.
// Bundle ID: com.shadow.overlay.privileged

#include <xpc/xpc.h>
#include <signal.h>
#include <libproc.h>
#include <string.h>
#include <strings.h>
#include <stdlib.h>

static int kill_by_name(const char *name) {
    int pids[4096];
    int count = proc_listallpids(pids, sizeof(pids));
    if (count <= 0) return 0;

    int killed = 0;
    char pname[PROC_PIDPATHINFO_MAXSIZE];
    for (int i = 0; i < count; i++) {
        if (pids[i] <= 1) continue;
        proc_name(pids[i], pname, sizeof(pname));
        if (strcasestr(pname, name)) {
            kill(pids[i], SIGKILL);
            killed++;
        }
    }
    return killed;
}

static void handle_peer(xpc_connection_t peer, xpc_object_t event) {
    if (xpc_get_type(event) == XPC_TYPE_ERROR) return;
    if (xpc_get_type(event) != XPC_TYPE_DICTIONARY) return;

    const char *cmd = xpc_dictionary_get_string(event, "command");
    if (!cmd) return;

    xpc_object_t reply = xpc_dictionary_create_reply(event);
    if (!reply) return;

    if (strcmp(cmd, "kill") == 0) {
        const char *name = xpc_dictionary_get_string(event, "name");
        int n = (name && *name) ? kill_by_name(name) : 0;
        xpc_dictionary_set_int64(reply, "killed", n);
        xpc_dictionary_set_bool(reply, "ok", true);
    } else if (strcmp(cmd, "ping") == 0) {
        xpc_dictionary_set_bool(reply, "ok", true);
    } else {
        xpc_dictionary_set_bool(reply, "ok", false);
        xpc_dictionary_set_string(reply, "error", "unknown command");
    }

    xpc_connection_send_message(peer, reply);
    xpc_release(reply);
}

static void connection_handler(xpc_connection_t conn) {
    xpc_connection_set_event_handler(conn, ^(xpc_object_t event) {
        handle_peer(conn, event);
    });
    xpc_connection_resume(conn);
}

int main(void) {
    xpc_main(connection_handler);
}
