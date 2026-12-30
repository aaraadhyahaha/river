// Fakes a sleep: the clock that runs on while the computer sleeps is ahead by as many seconds as the file $FAKE_SLEEP says.
//   cc -shared -fPIC -o sleep.so sleep.c      LD_PRELOAD=sleep.so FAKE_SLEEP=file river
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
int clock_gettime(clockid_t c, struct timespec *t) {
    static int (*real)(clockid_t, struct timespec *);
    if (!real) real = dlsym(RTLD_NEXT, "clock_gettime");
    int r = real(c, t);
    if (c != CLOCK_BOOTTIME) return r;
    FILE *f = fopen(getenv("FAKE_SLEEP"), "r");
    int s = 0;
    if (f) { if (fscanf(f, "%d", &s) != 1) s = 0; fclose(f); }
    t->tv_sec += s;
    return r;
}
