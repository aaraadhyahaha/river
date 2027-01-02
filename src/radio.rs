//! Keeps the Wi-Fi awake during a dictation. Its radio sleeps between packets to save power, and an answer that takes
//! longer than that, as from a server abroad, can wait in the router until the laptop sends something again. On 2027-01-02
//! that made 15 of 27 connections take a second or more, and none of 27 when something was sent all the time.
use std::net::{Ipv4Addr, UdpSocket};
use std::sync::mpsc;
use std::time::Duration;

const EVERY: Duration = Duration::from_millis(40);
const DISCARD: u16 = 9; // the port for what nobody wants

/// As long as this exists, the radio stays on.
pub struct Awake(#[allow(dead_code)] mpsc::Sender<()>); // dropping it ends the thread

pub fn awake() -> Awake {
    let (tx, rx) = mpsc::channel::<()>();
    std::thread::spawn(move || {
        let Ok(s) = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)) else { return };
        let mut n = 0u32;
        let mut to = None;
        loop {
            // the Wi-Fi can come, go or change meanwhile
            if n % 25 == 0 { to = router(&std::fs::read_to_string("/proc/net/route").unwrap_or_default(), |i| std::path::Path::new(&format!("/sys/class/net/{i}/wireless")).exists()); }
            n = n.wrapping_add(1);
            // one byte, to the router only. Whether it arrives doesn't matter
            if let Some(to) = to { let _ = s.send_to(&[0], (to, DISCARD)); }
            if rx.recv_timeout(EVERY) != Err(mpsc::RecvTimeoutError::Timeout) { return; }
        }
    });
    Awake(tx)
}

/// The router, if the way to the internet is a Wi-Fi.
fn router(routes: &str, wifi: impl Fn(&str) -> bool) -> Option<Ipv4Addr> {
    let all = routes.lines().skip(1).filter_map(|l| {
        let f: Vec<_> = l.split_whitespace().collect();
        let (to, mask) = (*f.get(1)?, *f.get(7)?);
        let via = u32::from_str_radix(f.get(2)?, 16).ok()?;
        (to == "00000000" && mask == "00000000").then_some((f[6].parse::<u32>().ok()?, f[0], via))
    });
    all.min().filter(|(_, i, via)| *via != 0 && wifi(i)).map(|(_, _, via)| Ipv4Addr::from(via.to_ne_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;
    const HEAD: &str = "Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\n";
    const WIFI: &str = "wlp2s0\t00000000\tFE01A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0\nwlp2s0\t0001A8C0\t00000000\t0001\t0\t0\t600\t00FFFFFF\t0\t0\t0\n";

    #[test]
    fn only_the_router_of_a_wifi() {
        let wifi = |i: &str| i.starts_with("wl");
        assert_eq!(router(&format!("{HEAD}{WIFI}"), wifi), Some(Ipv4Addr::new(192, 168, 1, 254)));
        // a cable that is used first, and no network at all
        assert_eq!(router(&format!("{HEAD}{WIFI}enp1s0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0\n"), wifi), None);
        assert_eq!(router(HEAD, wifi), None);
        assert_eq!(router("", wifi), None);
    }
}
