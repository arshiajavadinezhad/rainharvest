#pragma once

#include <Arduino.h>
#include <FS.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <stdio.h>

/// Persistent JSON-lines FIFO. acknowledge() must be called only after the
/// MQTT QoS 1 PUBACK for the exact message returned by peek().
class OfflineTelemetryBuffer {
 public:
  bool begin(uint32_t maxBytes = 64 * 1024) {
    _maxBytes = maxBytes;
    if (!LittleFS.begin(false)) return false;
    if (!_preferences.begin("rh-telemetry", false)) return false;

    const bool compacting = _preferences.getBool("compacting", false);
    const bool hasQueue = LittleFS.exists(kQueuePath);
    const bool hasBackup = LittleFS.exists(kBackupPath);

    if (compacting) {
      if (hasQueue) {
        // Replaying from zero is safe because the backend de-duplicates messageId.
        _readOffset = 0;
        _preferences.putULong64("offset", 0);
        LittleFS.remove(kBackupPath);
      } else if (hasBackup) {
        // Power failed between queue -> backup and temp -> queue.
        LittleFS.rename(kBackupPath, kQueuePath);
        _readOffset = _preferences.getULong64("offset", 0);
      }
      LittleFS.remove(kTempPath);
      _preferences.putBool("compacting", false);
    } else {
      _readOffset = _preferences.getULong64("offset", 0);
    }

    File file = LittleFS.open(kQueuePath, FILE_READ);
    if (file) {
      if (_readOffset > file.size()) {
        _readOffset = 0;
        _preferences.putULong64("offset", 0);
      }
      file.close();
    } else if (!compacting) {
      // The queue may have been deleted just before power loss at end-of-queue.
      _readOffset = 0;
      _preferences.putULong64("offset", 0);
    }

    _ready = true;
    return true;
  }

  String nextMessageId(const String& deviceId) {
    if (!_ready || deviceId.length() == 0) return "";
    const uint64_t sequence = _preferences.getULong64("sequence", 0) + 1;
    if (_preferences.putULong64("sequence", sequence) == 0) return "";

    char value[96];
    snprintf(value, sizeof(value), "%s-%llu", deviceId.c_str(),
             static_cast<unsigned long long>(sequence));
    return String(value);
  }

  /// Append one JSON sample containing messageId and ts. False means not stored.
  bool enqueue(const String& json) {
    if (!_ready || json.length() == 0 || json.indexOf('\n') >= 0) return false;
    File file = LittleFS.open(kQueuePath, FILE_APPEND);
    if (!file) return false;
    if (file.size() + json.length() + 1 > _maxBytes) {
      file.close();
      return false;
    }

    const size_t body = file.write(reinterpret_cast<const uint8_t*>(json.c_str()), json.length());
    const size_t newline = file.write(static_cast<uint8_t>('\n'));
    file.flush();
    file.close();
    return body == json.length() && newline == 1;
  }

  /// Return the queue head without deleting it. Repeated calls return the same record.
  bool peek(String& json) {
    if (!_ready) return false;
    if (_hasPending) {
      json = _pendingLine;
      return true;
    }

    File file = LittleFS.open(kQueuePath, FILE_READ);
    if (!file) return false;
    if (_readOffset >= file.size() || !file.seek(static_cast<uint32_t>(_readOffset))) {
      file.close();
      return false;
    }

    _pendingLine = file.readStringUntil('\n');
    file.close();
    if (_pendingLine.length() == 0) return false;

    _pendingBytes = _pendingLine.length() + 1;
    _hasPending = true;
    json = _pendingLine;
    return true;
  }

  /// Acknowledge only after PUBACK for the current queue head.
  bool acknowledge() {
    if (!_ready || !_hasPending) return false;
    const uint64_t nextOffset = _readOffset + _pendingBytes;
    if (_preferences.putULong64("offset", nextOffset) == 0) return false;

    _readOffset = nextOffset;
    _hasPending = false;
    _pendingLine = "";
    _pendingBytes = 0;
    compactIfNeeded();
    return true;
  }

  uint32_t queuedBytes() const {
    File file = LittleFS.open(kQueuePath, FILE_READ);
    if (!file) return 0;
    const uint32_t size = file.size();
    file.close();
    return size > _readOffset ? size - static_cast<uint32_t>(_readOffset) : 0;
  }

 private:
  static constexpr const char* kQueuePath = "/telemetry.queue";
  static constexpr const char* kTempPath = "/telemetry.tmp";
  static constexpr const char* kBackupPath = "/telemetry.bak";

  Preferences _preferences;
  uint32_t _maxBytes = 64 * 1024;
  uint64_t _readOffset = 0;
  size_t _pendingBytes = 0;
  String _pendingLine;
  bool _ready = false;
  bool _hasPending = false;

  void compactIfNeeded() {
    File source = LittleFS.open(kQueuePath, FILE_READ);
    if (!source) return;
    const uint32_t size = source.size();

    if (_readOffset >= size) {
      source.close();
      LittleFS.remove(kQueuePath);
      _readOffset = 0;
      _preferences.putULong64("offset", 0);
      return;
    }
    if (_readOffset < size / 2) {
      source.close();
      return;
    }

    LittleFS.remove(kTempPath);
    File target = LittleFS.open(kTempPath, FILE_WRITE);
    if (!target || !source.seek(static_cast<uint32_t>(_readOffset))) {
      source.close();
      if (target) target.close();
      LittleFS.remove(kTempPath);
      return;
    }

    bool copied = true;
    uint8_t chunk[256];
    while (source.available()) {
      const size_t count = source.read(chunk, sizeof(chunk));
      if (count == 0 || target.write(chunk, count) != count) {
        copied = false;
        break;
      }
    }
    target.flush();
    source.close();
    target.close();
    if (!copied) {
      LittleFS.remove(kTempPath);
      return;
    }

    if (_preferences.putBool("compacting", true) == 0) {
      LittleFS.remove(kTempPath);
      return;
    }

    LittleFS.remove(kBackupPath);
    if (!LittleFS.rename(kQueuePath, kBackupPath)) {
      _preferences.putBool("compacting", false);
      LittleFS.remove(kTempPath);
      return;
    }

    if (!LittleFS.rename(kTempPath, kQueuePath)) {
      LittleFS.rename(kBackupPath, kQueuePath);
      _preferences.putBool("compacting", false);
      return;
    }

    // Keep the marker and backup until the reset is durable. If Preferences
    // cannot persist the new offset, boot recovery will reset it to zero.
    if (_preferences.putULong64("offset", 0) == 0) return;
    _readOffset = 0;
    LittleFS.remove(kBackupPath);
    _preferences.putBool("compacting", false);
  }
};
