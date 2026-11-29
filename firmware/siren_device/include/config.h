#pragma once

#include <cstdint>

// DFPlayer pins and configuration
#define DFPLAYER_RX_PIN 20
#define DFPLAYER_TX_PIN 21
#define DFPLAYER_BUSY   5
#define USE_BUSY_PIN    true

// NRF24L01 pins
#define NRF_CE   4
#define NRF_CSN  3
#define NRF_SCK  6
#define NRF_MISO 7
#define NRF_MOSI 10

// Radio parameters (must match main_device)
#define RADIO_CHANNEL   90
#define RADIO_DATA_RATE RF24_250KBPS
#define RADIO_PA_LEVEL  RF24_PA_HIGH
#define RADIO_CRC_LENGTH RF24_CRC_16
#define RADIO_AUTO_ACK  false

// Radio pipe identifiers (byte arrays of length 6)
static const uint8_t PIPE_TO_DEVICE1[6] = "PIPE2"; // to main device
static const uint8_t PIPE_FROM_DEVICE1[6] = "PIPE1"; // from main device

// Packed radio payload – exactly 19 bytes
typedef struct __attribute__((packed)) RadioMessage {
    char command[16];
    uint8_t errorCode;
    uint16_t seq;
} RadioMessage;

// Siren-specific constants
#define SIREN_FOLDER 1
#define TRACK_ORANGE 1
#define TRACK_RED    2
#define DF_VOLUME    20 // 0-30

// Timing intervals (ms)
#define PLAY_DURATION_ORANGE_MS 10000UL
#define PLAY_DURATION_RED_MS    20000UL
#define HEARTBEAT_INTERVAL_MS   30000UL
#define RADIO_CHECK_MS          5000UL
#define DUPLICATE_WINDOW_MS     10000UL
