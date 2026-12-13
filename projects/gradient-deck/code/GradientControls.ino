#include <Arduino.h>
#include <Wire.h>

namespace {
constexpr uint8_t Address = 0x42;
constexpr uint8_t Axes[] = {A0, A1, A2, A3};
constexpr uint8_t Buttons[] = {2, 3, 4, 5};
// Magic, four little-endian 10-bit axes, active-high button mask, XOR.
uint8_t packet[11] = {};

// I keep the last complete reading ready for the ESP32. That way I do not
// have to read four analog pins while it waits for a reply.
void respond() {
    Wire.write(packet, sizeof(packet));
}

void sampleControls() {
    // 0x47 marks the beginning of the packet. Each joystick has two axes,
    // so the four readings take up the next eight bytes.
    uint8_t next[sizeof(packet)] = {0x47};
    for (uint8_t i = 0; i < 4; ++i) {
        // Discard the first sample after changing the ADC multiplexer.
        analogRead(Axes[i]);
        const uint16_t value = analogRead(Axes[i]);
        // A reading ranges from 0 to 1023. I send its low byte first and the
        // remaining two bits in the next byte.
        next[1 + 2*i] = value & 0xff;
        next[2 + 2*i] = value >> 8;
        // The pull-up makes an open button read HIGH. A press connects it to
        // ground, so I set the corresponding bit when the pin reads LOW.
        if (digitalRead(Buttons[i]) == LOW) next[9] |= 1 << i;
    }
    // XOR the first ten bytes. The ESP32 checks the result on its end.
    for (uint8_t i = 0; i < 10; ++i) next[10] ^= next[i];
    // Keep the request interrupt from sending part of the previous reading
    // and part of this one. Only the copy needs to be protected.
    noInterrupts();
    memcpy(packet, next, sizeof(packet));
    interrupts();
}
}

void setup() {
    for (uint8_t pin : Buttons) pinMode(pin, INPUT_PULLUP);
    sampleControls();
    Wire.begin(Address);
    Wire.onRequest(respond);
}

void loop() {
    sampleControls();
    // Wait two milliseconds between scans. The ESP32 requests its own updates.
    delay(2);
}
