// The worker owns one instance. Read the result before the next request.
use inkcommons_cursive::font::{build, FontParams, PRESETS};
use std::cell::RefCell;

thread_local! {
    static INPUT: RefCell<[u8; 4096]> = const { RefCell::new([0; 4096]) };
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub fn input() -> *mut u8 {
    INPUT.with_borrow_mut(|buf| buf.as_mut_ptr())
}

#[no_mangle]
pub fn output() -> *const u8 {
    OUTPUT.with_borrow(|buf| buf.as_ptr())
}

// The preset catalog comes from Rust, including numeric defaults and names.
#[no_mangle]
pub fn catalog() -> usize {
    let mut list = String::new();
    for &name in PRESETS {
        list.push_str(name);
        list.push(' ');
        list.push_str(&FontParams::preset(name).unwrap().to_query());
        list.push('\n');
    }
    let size = list.len();
    OUTPUT.set(list.into_bytes());
    size
}

#[no_mangle]
pub fn generate(len: usize) -> i32 {
    let result = INPUT.with_borrow(|buf| {
        let query = buf
            .get(..len)
            .and_then(|b| std::str::from_utf8(b).ok())
            .ok_or("Invalid settings")?;
        build(&FontParams::from_query(query)?)
    });
    let (data, sign) = match result {
        Ok(data) => (data, 1),
        Err(message) => (message.as_bytes().to_vec(), -1),
    };
    let len = data.len() as i32;
    OUTPUT.set(data);
    sign * len
}
