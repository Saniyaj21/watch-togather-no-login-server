const mongoose = require("mongoose");

const roomSchema = new mongoose.Schema({
  roomId: { type: String, unique: true, required: true },
  hostSocketId: { type: String, default: null },
  hostName: { type: String, default: "" },
  videoUrl: { type: String, default: null },
  videoType: { type: String, enum: ["youtube", "direct", "iframe"], default: null },
  // When the current video link was set; used by the 24h link cleanup
  videoSetAt: { type: Date, default: null },
  videoState: {
    isPlaying: { type: Boolean, default: false },
    currentTime: { type: Number, default: 0 },
    lastUpdatedAt: { type: Date, default: Date.now },
  },
  participants: [
    {
      socketId: { type: String, required: true },
      name: { type: String, required: true },
      joinedAt: { type: Date, default: Date.now },
    },
  ],
  queue: [
    {
      url: { type: String, required: true },
      videoType: { type: String, enum: ["youtube", "direct", "iframe"] },
      addedBy: { type: String },
      addedAt: { type: Date, default: Date.now },
    },
  ],
  currentQueueIndex: { type: Number, default: -1 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  lastActivityAt: { type: Date, default: Date.now },
});

// Rooms are permanent. Video links inside them expire via utils/roomMaintenance.js.
// The old TTL index on lastActivityAt is dropped at startup (see dropRoomTtlIndex).

module.exports = mongoose.model("Room", roomSchema);
