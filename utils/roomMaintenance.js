const Room = require("../models/Room");
const { clearedVideoFields } = require("./roomVideo");

const LINK_TTL_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

// Rooms used to expire through a TTL index on lastActivityAt. Removing it from
// the schema does not remove it from MongoDB, so drop it explicitly. Safe to run
// on every start: a missing index or collection is ignored.
async function dropRoomTtlIndex() {
  try {
    await Room.collection.dropIndex("lastActivityAt_1");
    console.log("[Maintenance] Dropped room TTL index — rooms are now permanent");
  } catch (err) {
    if (err.codeName === "IndexNotFound" || err.codeName === "NamespaceNotFound") return;
    console.error("[Maintenance] Failed to drop room TTL index:", err.message);
  }
}

// No socket can be connected before the server starts listening, so any
// participant still stored is left over from a crash or restart. Without this,
// permanent rooms would keep "ghost" members forever and never count as empty.
async function resetStaleParticipants() {
  try {
    const res = await Room.updateMany(
      { "participants.0": { $exists: true } },
      { $set: { participants: [], hostSocketId: null } }
    );
    if (res.modifiedCount) {
      console.log(`[Maintenance] Cleared stale participants in ${res.modifiedCount} room(s)`);
    }
  } catch (err) {
    console.error("[Maintenance] Failed to reset participants:", err.message);
  }
}

// Removes video links older than 24h — the current video and queue items — but
// only from rooms nobody is in, so a video is never pulled out mid-watch.
async function cleanupExpiredLinks(io) {
  try {
    const cutoff = new Date(Date.now() - LINK_TTL_MS);

    const rooms = await Room.find({
      participants: { $size: 0 },
      $or: [
        { "queue.addedAt": { $lt: cutoff } },
        { videoUrl: { $ne: null }, videoSetAt: { $lt: cutoff } },
        // Videos set before videoSetAt existed: fall back to the last player update
        { videoUrl: { $ne: null }, videoSetAt: null, "videoState.lastUpdatedAt": { $lt: cutoff } },
      ],
    });

    let cleaned = 0;
    for (const room of rooms) {
      // Double-check against live sockets in case someone is connected
      if (io.sockets.adapter.rooms.get(room.roomId)?.size) continue;

      const setAt = room.videoSetAt || room.videoState?.lastUpdatedAt;
      const videoExpired = !!room.videoUrl && (!setAt || setAt < cutoff);

      const playingItem = room.currentQueueIndex >= 0 ? room.queue[room.currentQueueIndex] : null;
      const queue = room.queue.filter((item) => !item.addedAt || item.addedAt >= cutoff);

      const update = videoExpired
        ? { ...clearedVideoFields(), queue }
        : { queue, currentQueueIndex: playingItem ? queue.indexOf(playingItem) : -1 };

      // Re-check emptiness in the filter: someone may have joined since the find
      const res = await Room.updateOne(
        { _id: room._id, participants: { $size: 0 } },
        { $set: update }
      );
      if (res.modifiedCount) cleaned++;
    }

    if (cleaned) console.log(`[Maintenance] Removed expired video links from ${cleaned} room(s)`);
  } catch (err) {
    console.error("[Maintenance] Link cleanup error:", err.message);
  }
}

// Run before the server starts accepting connections.
async function prepareRooms() {
  await dropRoomTtlIndex();
  await resetStaleParticipants();
}

function startLinkCleanup(io) {
  cleanupExpiredLinks(io);
  setInterval(() => cleanupExpiredLinks(io), SWEEP_INTERVAL_MS);
}

module.exports = { prepareRooms, startLinkCleanup };
