/*
 * Independent frame-by-frame playback check for the two exported samples.
 * Link to libmpv, with its built-in subtitle decoder. No FFmpeg filter or
 * timecode parser from Wait for It is used to read the submitted SRT.
 *
 * cc -O2 tests/player.c -lmpv -o test-results/player
 * test-results/player Race public/samples/Race.mp4 examples/Race.timed.srt
 */
#include <locale.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

/* Declaration-only subset of the public libmpv client API for systems
 * that ship the shared library without the development headers. */
typedef struct mpv_handle mpv_handle;
extern mpv_handle *mpv_create(void);
extern int mpv_initialize(mpv_handle *);
extern void mpv_terminate_destroy(mpv_handle *);
extern int mpv_set_option_string(mpv_handle *, const char *, const char *);
extern char *mpv_get_property_string(mpv_handle *, const char *);
extern int mpv_command(mpv_handle *, const char **);
extern void mpv_free(void *);
extern const char *mpv_error_string(int);

static void check(int rc) {
    if (rc < 0) {
        fprintf(stderr, "mpv error: %s\n", mpv_error_string(rc));
        exit(2);
    }
}

static const char *expected(int race, int frame) {
    if (race) {
        if (frame >= 20 && frame < 78) return "And the winner is…";
        if (frame >= 80 && frame < 120) return "BLUE!";
    } else {
        if (frame >= 18 && frame < 130) return "17 meters. Standing by for touchdown.";
        if (frame >= 130 && frame < 169) return "Touchdown confirmed!";
        if (frame >= 169 && frame < 241) return "[cheering]\nInSight is on the surface of Mars!";
        if (frame >= 241 && frame < 295) return "[laughter and applause]";
    }
    return "";
}

int main(int argc, char **argv) {
    if (argc != 4 || (strcmp(argv[1], "Race") && strcmp(argv[1], "Mars"))) {
        fprintf(stderr, "usage: %s Race|Mars video.mp4 export.srt\n", argv[0]);
        return 2;
    }
    const int race = strcmp(argv[1], "Race") == 0;
    const int count = race ? 125 : 298;
    setlocale(LC_NUMERIC, "C");
    mpv_handle *player = mpv_create();
    if (!player) return 2;
    const char *options[][2] = {
        {"config", "no"}, {"vo", "null"}, {"audio", "no"}, {"sub-auto", "no"},
        {"load-scripts", "no"}, {"pause", "yes"}, {"keep-open", "yes"},
        {"sub-fix-timing", "no"}, {NULL, NULL}
    };
    for (int i = 0; options[i][0]; ++i)
        check(mpv_set_option_string(player, options[i][0], options[i][1]));
    check(mpv_initialize(player));
    const char *load[] = {"loadfile", argv[2], NULL};
    check(mpv_command(player, load));
    int ready = 0;
    for (int i = 0; i < 500; ++i) {
        char *duration = mpv_get_property_string(player, "duration");
        if (duration) {
            mpv_free(duration);
            ready = 1;
            break;
        }
        usleep(10000);
    }
    if (!ready) {
        fputs("Video did not load.\n", stderr);
        mpv_terminate_destroy(player);
        return 2;
    }
    const char *sub[] = {"sub-add", argv[3], "select", NULL};
    check(mpv_command(player, sub));
    usleep(150000);
    int failed = 0;
    for (int frame = 0; frame < count; ++frame) {
        char ts[32];
        snprintf(ts, sizeof ts, "%.2f", frame / 25.0);
        const char *seek[] = {"seek", ts, "absolute+exact", NULL};
        check(mpv_command(player, seek));
        usleep(30000);
        for (int retry = 0; retry < 200; ++retry) {
            char *seeking = mpv_get_property_string(player, "seeking");
            const int idle = seeking && strcmp(seeking, "no") == 0;
            mpv_free(seeking);
            if (idle) break;
            usleep(5000);
        }
        char *actual = mpv_get_property_string(player, "time-pos");
        char *line = mpv_get_property_string(player, "sub-text");
        const char *want = expected(race, frame);
        if (!actual || (int)(atof(actual) * 1000 + 0.5) != frame * 40 ||
            strcmp(want, line ? line : "") != 0) {
            fprintf(stderr, "Mismatch on frame %d at %s s. Player position %s, caption [%s]\n",
                    frame, ts, actual ? actual : "missing", line ? line : "");
            ++failed;
        }
        mpv_free(actual);
        mpv_free(line);
    }
    mpv_terminate_destroy(player);
    printf("%s: %d of %d frames matched.\n", argv[1], count - failed, count);
    return failed != 0;
}
