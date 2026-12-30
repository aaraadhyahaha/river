//! Time as the rest of the system counts it.
use std::time::{Duration, Instant};

fn read(clock: libc::clockid_t) -> Duration {
    let mut t = libc::timespec { tv_sec: 0, tv_nsec: 0 };
    unsafe { libc::clock_gettime(clock, &mut t) };
    Duration::new(t.tv_sec as u64, t.tv_nsec as u32)
}

/// How long the computer has slept since it was started. `Instant` stands still meanwhile.
pub fn slept() -> Duration {
    // in this order: a pause between the two looks like less sleep, never like more
    let boot = read(libc::CLOCK_BOOTTIME);
    boot.saturating_sub(read(libc::CLOCK_MONOTONIC))
}

/// It has slept since `slept` said `before`. The two clocks are not read at once, so a little is allowed.
pub fn slept_since(before: Duration) -> bool {
    slept() > before + Duration::from_millis(500)
}

/// When the compositor saw something, from the time it sent along. Now, if that makes no sense.
pub fn from_compositor(sent: Duration) -> Instant {
    let now = Instant::now();
    let age = read(libc::CLOCK_MONOTONIC).checked_sub(sent).filter(|a| *a < Duration::from_secs(60));
    age.and_then(|a| now.checked_sub(a)).unwrap_or(now)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_that_was_read_late_keeps_its_time() {
        let sent = read(libc::CLOCK_MONOTONIC) - Duration::from_millis(400);
        let age = from_compositor(sent).elapsed();
        assert!(age >= Duration::from_millis(400) && age < Duration::from_millis(450), "{age:?}");
        // another clock, or a time to come
        assert!(from_compositor(Duration::ZERO).elapsed() < Duration::from_millis(50));
        assert!(from_compositor(sent + Duration::from_secs(9)).elapsed() < Duration::from_millis(50));
    }

    #[test]
    fn no_sleep_while_awake() {
        let before = slept();
        std::thread::sleep(Duration::from_millis(30));
        assert!(!slept_since(before));
    }
}
