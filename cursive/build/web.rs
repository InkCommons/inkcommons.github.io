// Single-threaded WebAssembly bridge. The browser writes one UTF-8 line at
// a time and copies the resulting points before requesting another line.
use inkcommons_cursive::{
    layout_french_with_marks, layout_school_with_marks, FrenchHand, FrenchStyle, MarkSchedule,
    SchoolFeatures, Writer,
};
use std::cell::RefCell;

const HANDS: [FrenchHand; 10] = [
    FrenchHand::Everyday,
    FrenchHand::Connected,
    FrenchHand::Anglaise,
    FrenchHand::Ronde,
    FrenchHand::Manuscript,
    FrenchHand::Ecole,
    FrenchHand::Anglaise1900,
    FrenchHand::Traditionnelle,
    FrenchHand::Eduscol2013A,
    FrenchHand::Eduscol2013B,
];

thread_local! {
    static TEXT: RefCell<[u8; 512]> = const { RefCell::new([0; 512]) };
    static PRESET: RefCell<[f64; 6]> = const { RefCell::new([0.; 6]) };
    static WRITER: RefCell<Writer> = RefCell::new(Writer::default());
    static SCHEDULE: RefCell<MarkSchedule> = RefCell::new(MarkSchedule::default());
    static TIMINGS: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static PATH: RefCell<Vec<[f64; 6]>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub fn input() -> *mut u8 {
    TEXT.with_borrow_mut(|text| text.as_mut_ptr())
}

#[no_mangle]
pub fn preset(hand: usize) -> *const f64 {
    let pen = HANDS[hand].pen();
    PRESET.with_borrow_mut(|values| {
        *values = [
            pen.slant,
            pen.width,
            pen.variation,
            pen.word_spacing,
            pen.pressure_min,
            pen.pressure_max,
        ];
        values.as_ptr()
    })
}

// Set the next layout's writer and return the grip angle used by the cursor.
#[no_mangle]
pub fn set_writer(side: u32, position: u32, crossbar: u32, paper: f64, angle: f64) -> f64 {
    let Some(writer) = Writer::from_ids(side, position, crossbar, paper, angle) else {
        return f64::NAN;
    };
    WRITER.set(writer);
    writer.grip_angle()
}

// Keep the six-number point layout compatible with previous clients.
#[no_mangle]
pub fn set_marks(bits: u32) -> bool {
    let Some(schedule) = MarkSchedule::from_bits(bits) else {
        return false;
    };
    SCHEDULE.set(schedule);
    true
}

#[no_mangle]
pub fn mark_timings() -> *const u8 {
    TIMINGS.with_borrow(|timings| timings.as_ptr())
}

// Carry the engine's boundary rules across separately measured words and soft wraps.
#[no_mangle]
pub fn capital_after(context: u32, scalar: u32) -> u32 {
    let at = inkcommons_cursive::CapitalContext::from_id(context).unwrap_or_default();
    at.after(char::from_u32(scalar).unwrap_or_default()) as u32
}

#[no_mangle]
pub fn layout(
    len: usize,
    hand: usize,
    slant: f64,
    width: f64,
    variation: f64,
    word_spacing: f64,
    pressure_min: f64,
    pressure_max: f64,
    o_exit: f64,
    lift: u32,
    immediate: u32,
    seed: u32,
    capitals: u32,
    context: u32,
    school: u32,
) -> usize {
    let Some(&hand) = HANDS.get(hand) else {
        return 0;
    };
    let mut pen = hand.pen();
    pen.slant = slant;
    pen.width = width;
    pen.variation = variation;
    pen.word_spacing = word_spacing;
    pen.pressure_min = pressure_min;
    pen.pressure_max = pressure_max;
    let style = FrenchStyle {
        ornate_capitals: inkcommons_cursive::OrnateCapitals::from_id(capitals).unwrap_or_default(),
        capital_context: inkcommons_cursive::CapitalContext::from_id(context).unwrap_or_default(),
        o_exit,
        lift_before_rounds: lift != 0,
        defer_marks: immediate == 0,
    };
    TEXT.with_borrow(|bytes| {
        let text = std::str::from_utf8(bytes.get(..len)?).ok()?;
        let gesture = WRITER
            .with_borrow(|writer| {
                SCHEDULE.with_borrow(|schedule| {
                    if hand == FrenchHand::Ecole && (1..=4).contains(&school) {
                        let model = SchoolFeatures::lined(matches!(school, 2 | 4), school >= 3);
                        return layout_school_with_marks(
                            text,
                            seed.into(),
                            &pen,
                            &style,
                            &model,
                            writer,
                            *schedule,
                        );
                    }
                    layout_french_with_marks(
                        text,
                        seed.into(),
                        &pen,
                        &style,
                        hand,
                        writer,
                        *schedule,
                    )
                })
            })
            .ok()?;
        let points = gesture.points;
        TIMINGS.with_borrow_mut(|timings| {
            timings.clear();
            timings.resize(points.len(), 0);
            for span in gesture.marks {
                timings[span.range].fill(span.timing as u8);
            }
        });
        PATH.with_borrow_mut(|path| {
            path.clear();
            path.extend(points.iter().map(|p| {
                [
                    p.x,
                    p.y,
                    p.pressure,
                    p.time_ms,
                    p.pen_down.into(),
                    p.letter.into(),
                ]
            }));
            Some(path.len())
        })
    })
    .unwrap_or(0)
}

#[no_mangle]
pub fn points() -> *const f64 {
    PATH.with_borrow(|path| path.as_ptr().cast())
}
