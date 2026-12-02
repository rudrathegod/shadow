// SMJobBless installer + XPC client for Shadow's privileged helper.
// Usage:
//   installer --install          prompt for auth, install helper via SMJobBless
//   installer --kill <name>      ask running helper to kill processes by name
//   installer --ping             check helper is alive

#import <Foundation/Foundation.h>
#import <ServiceManagement/ServiceManagement.h>
#import <Security/Authorization.h>
#include <xpc/xpc.h>
#include <stdio.h>
#include <string.h>

#define HELPER_ID "com.shadow.overlay.privileged"

static int do_install(void) {
    AuthorizationRef auth = NULL;
    OSStatus status = AuthorizationCreate(NULL, kAuthorizationEmptyEnvironment,
                                          kAuthorizationFlagDefaults, &auth);
    if (status != errAuthorizationSuccess) {
        fprintf(stderr, "AuthorizationCreate: %d\n", (int)status);
        return 1;
    }

    CFErrorRef err = NULL;
    Boolean ok = SMJobBless(kSMDomainSystemLaunchd, CFSTR(HELPER_ID), auth, &err);
    AuthorizationFree(auth, kAuthorizationFlagDestroyRights);

    if (!ok) {
        if (err) {
            CFStringRef desc = CFErrorCopyDescription(err);
            char buf[512];
            CFStringGetCString(desc, buf, sizeof(buf), kCFStringEncodingUTF8);
            fprintf(stderr, "SMJobBless: %s\n", buf);
            CFRelease(desc);
            CFRelease(err);
        }
        return 1;
    }
    printf("ok\n");
    return 0;
}

static int do_xpc(const char *cmd, const char *name) {
    xpc_connection_t conn = xpc_connection_create_mach_service(
        HELPER_ID, NULL, XPC_CONNECTION_MACH_SERVICE_PRIVILEGED);
    if (!conn) {
        fprintf(stderr, "xpc_connection_create: failed\n");
        return 1;
    }
    xpc_connection_set_event_handler(conn, ^(xpc_object_t e) { (void)e; });
    xpc_connection_resume(conn);

    xpc_object_t msg = xpc_dictionary_create(NULL, NULL, 0);
    xpc_dictionary_set_string(msg, "command", cmd);
    if (name) xpc_dictionary_set_string(msg, "name", name);

    xpc_object_t reply = xpc_connection_send_message_with_reply_sync(conn, msg);
    xpc_release(msg);
    xpc_connection_cancel(conn);
    xpc_release(conn);

    if (!reply || xpc_get_type(reply) == XPC_TYPE_ERROR) {
        fprintf(stderr, "no reply from helper\n");
        if (reply) xpc_release(reply);
        return 1;
    }

    bool ok = xpc_dictionary_get_bool(reply, "ok");
    int64_t killed = xpc_dictionary_get_int64(reply, "killed");
    const char *err = xpc_dictionary_get_string(reply, "error");
    xpc_release(reply);

    if (!ok) {
        fprintf(stderr, "helper error: %s\n", err ? err : "unknown");
        return 1;
    }
    if (killed > 0)
        printf("killed %lld\n", killed);
    else
        printf("ok\n");
    return 0;
}

int main(int argc, char *argv[]) {
    if (argc < 2) {
        fprintf(stderr, "usage: installer --install | --kill <name> | --ping\n");
        return 1;
    }
    if (strcmp(argv[1], "--install") == 0) return do_install();
    if (strcmp(argv[1], "--kill") == 0) {
        if (argc < 3) { fprintf(stderr, "--kill requires a name\n"); return 1; }
        return do_xpc("kill", argv[2]);
    }
    if (strcmp(argv[1], "--ping") == 0) return do_xpc("ping", NULL);
    fprintf(stderr, "unknown: %s\n", argv[1]);
    return 1;
}
