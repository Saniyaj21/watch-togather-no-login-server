const Room = require("../models/Room");

// Fields that reset the player to "no video". Shared by every path that clears
// the current video: host clear, removing the playing queue item, queue end,
// and the 24h link cleanup.
function clearedVideoFields() {
  return {
    videoUrl: null,
    videoType: null,
    videoSetAt: null,
    currentQueueIndex: -1,
    "videoState.isPlaying": false,
    "videoState.currentTime": 0,
    "videoState.lastUpdatedAt": new Date(),
  };
}

// Clears the current video for the room and tells every connected member.
async function clearRoomVideo(io, roomId) {
  await Room.updateOne({ roomId }, { $set: clearedVideoFields() });
  io.to(roomId).emit("video:cleared");
}

module.exports = { clearRoomVideo, clearedVideoFields };
