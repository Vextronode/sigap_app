// Siren Device Firmware (ESP32‑C3)
// Converted from sigap_perangkat_sirine_jarak_jauh.ino

#include <Arduino.h>
#include <SPI.h>
#include <RF24.h>
#include <DFRobotDFPlayerMini.h>
#include "config.h"

// Forward declaration for the Arduino delay function (in case the header is not yet seen)
extern void delay(uint32_t ms);


// Global objects
HardwareSerial dfSerial(1);          // use UART1 (pins defined in config.h)
DFRobotDFPlayerMini dfPlayer;
RF24 radio(NRF_CE, NRF_CSN);

// State variables
bool radioReady    = false;
bool dfPlayerReady = false;
bool isPlaying     = false;
unsigned long playStartTime = 0;
unsigned long currentPlayDuration = 0;
unsigned long lastHeartbeatSent = 0;
unsigned long lastRadioCheck = 0;
unsigned long radioReinitCount = 0;

uint16_t heartbeatSeq = 0;
bool hasLastTrigger = false;
uint16_t lastTriggerSeq = 0;
uint8_t lastTriggerPlayResult = 0;
unsigned long lastTriggerRxTime = 0;

// ---------------------------------------------------------------------------
// DFPlayer handling
// ---------------------------------------------------------------------------
void initDfPlayer() {
    Serial.println("[DFPlayer] Initializing...");
    // Try normal mode with ACK first; many clone modules ignore ACK.
    bool ok = dfPlayer.begin(dfSerial, true, true);
    if (!ok) {
        Serial.println("[DFPlayer] ACK mode failed, trying without ACK...");
        delay(500);
        ok = dfPlayer.begin(dfSerial, false, true);
    }
    if (ok) {
        delay(200);
        dfPlayer.volume(DF_VOLUME);
        dfPlayerReady = true;
        Serial.println("[DFPlayer] Ready. Press 'i' for info.");
    } else {
        dfPlayerReady = false;
        Serial.println("[DFPlayer] FAILED! Check wiring and microSD.");
    }
}

void printDfPlayerInfo() {
    if (!dfPlayerReady) {
        Serial.println("[Info] DFPlayer not ready.");
        return;
    }
    int total    = dfPlayer.readFileCounts();
    delay(100);
    int inFolder = dfPlayer.readFileCountsInFolder(SIREN_FOLDER);
    delay(100);
    int volume   = dfPlayer.readVolume();
    Serial.println("========== DFPlayer INFO ==========");
    Serial.print("Total files on card : "); Serial.println(total);
    Serial.print("Files in folder 01 : "); Serial.println(inFolder);
    Serial.print("Volume (0‑30)      : "); Serial.println(volume);
    Serial.print("BUSY pin state     : ");
    Serial.println(digitalRead(DFPLAYER_BUSY) == LOW ? "LOW (playing)" : "HIGH (idle)");
    if (inFolder >= 2) {
        Serial.println("- Folder 01 OK.");
    } else if (inFolder <= 0) {
        Serial.println("- Folder 01 NOT readable. Check FAT32, size ≤32 GB.");
    } else {
        Serial.println("- Only 1 file in folder 01. Need 001.mp3 and 002.mp3.");
    }
    Serial.println("===================================");
}

// ---------------------------------------------------------------------------
// Radio handling
// ---------------------------------------------------------------------------
void printRadioConfig() {
    Serial.print("[NRF24] PA="); Serial.print(radio.getPALevel());
    Serial.print(" DR="); Serial.print(radio.getDataRate());
    Serial.print(" CH="); Serial.print(radio.getChannel());
    Serial.print(" PAYLOAD="); Serial.print(radio.getPayloadSize());
    Serial.print(" CRC="); Serial.print(radio.getCRCLength());
    Serial.print(" PLUS="); Serial.println(radio.isPVariant() ? "yes" : "no");
}

void setupRadio() {
    SPI.begin(NRF_SCK, NRF_MISO, NRF_MOSI, NRF_CSN);
    if (!radio.begin() || !radio.isChipConnected()) {
        Serial.println("[NRF24] Init failed – check wiring.");
        radioReady = false;
        return;
    }
    radio.setChannel(RADIO_CHANNEL);
    radio.setDataRate(RADIO_DATA_RATE);
    radio.setPALevel(RADIO_PA_LEVEL);
    radio.setCRCLength(RADIO_CRC_LENGTH);
    radio.setAutoAck(RADIO_AUTO_ACK);
    radio.setPayloadSize(sizeof(RadioMessage));
    radio.openWritingPipe(PIPE_TO_DEVICE1);
    radio.openReadingPipe(1, PIPE_FROM_DEVICE1);
    radio.startListening();
    radioReady = true;
    Serial.println("[NRF24] Ready.");
    printRadioConfig();
}

void checkRadioHealth() {
    if (!radioReady && millis() - lastRadioCheck >= RADIO_CHECK_MS) {
        lastRadioCheck = millis();
        Serial.println("[NRF24] Attempting re‑init...");
        setupRadio();
        radioReinitCount++;
    }
}

void handleRadioCommand(const RadioMessage &msg) {
    // Expected commands: "TRIGGER", "ACK_PLAY", "HEARTBEAT"
    if (strcmp(msg.command, "TRIGGER") == 0) {
        // Prevent duplicate triggers within the duplicate window
        if (hasLastTrigger && msg.seq == lastTriggerSeq && millis() - lastTriggerRxTime < DUPLICATE_WINDOW_MS) {
            Serial.println("[NRF24] Duplicate trigger ignored.");
            return;
        }
        hasLastTrigger = true;
        lastTriggerSeq = msg.seq;
        lastTriggerRxTime = millis();
        // Play siren according to payload (errorCode holds track id)
        uint8_t track = msg.errorCode; // 1 = ORANGE, 2 = RED
        playSiren(track);
        // Send ACK_PLAY back to main device
        sendRadio("ACK_PLAY", track, msg.seq, 1, true);
    } else if (strcmp(msg.command, "ACK_PLAY") == 0) {
        // ACK from main device – could be used for logging
        Serial.println("[NRF24] Received ACK_PLAY from main.");
    } else if (strcmp(msg.command, "HEARTBEAT") == 0) {
        // Heartbeat – ignore payload, just acknowledge if needed
        Serial.println("[NRF24] Heartbeat received.");
    }
}

void checkRadioIncoming() {
    if (!radioReady) return;
    if (radio.available()) {
        RadioMessage msg;
        radio.read(&msg, sizeof(msg));
        Serial.print("[NRF24] Received: ");
        Serial.print(msg.command); Serial.print(" seq="); Serial.print(msg.seq);
        Serial.print(" err="); Serial.println(msg.errorCode);
        handleRadioCommand(msg);
        // Reset listening after a possible write
        radio.startListening();
    }
}

void sendRadio(const char *command, uint8_t errCode, uint16_t seq, uint8_t copies, bool requireAck) {
    if (!radioReady) return;
    RadioMessage out{};
    strncpy(out.command, command, sizeof(out.command) - 1);
    out.errorCode = errCode;
    out.seq = seq;
    radio.stopListening();
    for (uint8_t i = 0; i < copies; ++i) {
        bool ok = radio.write(&out, sizeof(out));
        Serial.print("[NRF24] Send "); Serial.print(command); Serial.print(" copy "); Serial.print(i+1);
        Serial.print(ok ? " OK" : " FAIL"); Serial.println();
        if (requireAck && !ok) {
            // No hardware ACK – just continue
        }
        delay(2);
    }
    radio.startListening();
}

// ---------------------------------------------------------------------------
// Siren playback
// ---------------------------------------------------------------------------
void playSiren(uint8_t track) {
    if (!dfPlayerReady) {
        Serial.println("[Sirine] DFPlayer not ready – cannot play.");
        return;
    }
    unsigned long duration = (track == TRACK_ORANGE) ? PLAY_DURATION_ORANGE_MS : PLAY_DURATION_RED_MS;
    dfPlayer.playFolder(SIREN_FOLDER, track);
    isPlaying = true;
    playStartTime = millis();
    currentPlayDuration = duration;
    Serial.printf("[Sirine] Playing track %d for %lu ms\n", track, duration);
}

// ---------------------------------------------------------------------------
// Serial test commands
// ---------------------------------------------------------------------------
void checkSerialTest() {
    if (!Serial.available()) return;
    char c = Serial.read();
    switch (c) {
        case '1':
            playSiren(TRACK_ORANGE);
            break;
        case '2':
            playSiren(TRACK_RED);
            break;
        case 's':
            if (dfPlayerReady) dfPlayer.stop();
            isPlaying = false;
            Serial.println("[Sirine] Stopped playback.");
            break;
        case 'i':
            printDfPlayerInfo();
            break;
        default:
            Serial.println("[Cmd] Unknown command. Use 1,2,s,i.");
    }
}

// ---------------------------------------------------------------------------
// Arduino entry points
// ---------------------------------------------------------------------------
void setup() {
    Serial.begin(115200);
    delay(1500); // give DFPlayer time to boot
    Serial.println("=== SIGAP Siren Device (NRF24) ===");

    // Initialise DFPlayer serial (RX/TX defined in config.h)
    dfSerial.begin(9600, SERIAL_8N1, DFPLAYER_RX_PIN, DFPLAYER_TX_PIN);
    initDfPlayer();

    // Initialise radio
    heartbeatSeq = static_cast<uint16_t>(esp_random());
    setupRadio();

    Serial.println("Manual test: 1=ORANGE, 2=RED, s=stop, i=info DFPlayer");
}

void loop() {
    // Radio housekeeping
    checkRadioHealth();
    checkRadioIncoming();
    checkSerialTest();

    // Playback timeout handling
    unsigned long now = millis();
    if (isPlaying && now - playStartTime >= currentPlayDuration) {
        Serial.println("[Sirine] Playback finished, stopping.");
        if (dfPlayerReady) dfPlayer.stop();
        isPlaying = false;
    }

    // Periodic heartbeat to main device (sent even if not playing)
    if (now - lastHeartbeatSent >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatSent = now;
        // If DFPlayer has problems, try to re‑init
        if (!dfPlayerReady && !isPlaying) initDfPlayer();
        // Send heartbeat: errorCode = 0 if ready, 1 if not ready
        sendRadio("HEARTBEAT", dfPlayerReady ? 0 : 1, ++heartbeatSeq, 5, true);
    }

    delay(2);
}
