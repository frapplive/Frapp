package live.frapp.chatvideo

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.Metadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.container.Mp4OrientationData
import androidx.media3.muxer.BufferInfo
import androidx.media3.muxer.Mp4Muxer
import androidx.media3.muxer.Muxer
import androidx.media3.muxer.MuxerException
import androidx.media3.muxer.SeekableMuxerOutput
import com.google.common.collect.ImmutableList
import java.io.FileNotFoundException
import java.nio.ByteBuffer

/**
 * media3's MP4 writer, given the samples and nothing about where or when they
 * were filmed.
 *
 * Transformer hands the muxer every metadata entry it read from the source
 * (`MuxerWrapper.addTrackFormat`), and the writer keeps the ones it knows:
 * the place (`Mp4LocationData`), the capture times, `mdta` keys and XMP. Only
 * the picture's rotation gets past here, so anything media3 learns to carry
 * later is dropped too.
 *
 * It stands in for Transformer's own `InAppMp4Muxer`, which wraps the same
 * writer, for the one thing that class doesn't offer: how much room is left
 * at the front of the file for the index.
 */
@OptIn(UnstableApi::class)
class LocationFreeMuxer private constructor(private val inner: Mp4Muxer) : Muxer {
  override fun addTrack(format: Format): Int {
    val track = inner.addTrack(format)
    // Transformer encodes a portrait video on its side and says so here.
    if (MimeTypes.isVideo(format.sampleMimeType)) {
      inner.addMetadataEntry(Mp4OrientationData(format.rotationDegrees))
    }
    return track
  }

  override fun writeSampleData(trackId: Int, byteBuffer: ByteBuffer, bufferInfo: BufferInfo) {
    inner.writeSampleData(trackId, byteBuffer, bufferInfo)
  }

  override fun addMetadataEntry(metadataEntry: Metadata.Entry) {
    if (metadataEntry is Mp4OrientationData) inner.addMetadataEntry(metadataEntry)
  }

  override fun close() {
    inner.close()
  }

  /**
   * `indexBytes` is the room kept after the file's header for its index, so
   * the video plays while it downloads. The writer falls back to the end of
   * the file when the index outgrows the room, and the room stays in the file
   * either way.
   */
  class Factory(private val indexBytes: Int) : Muxer.Factory {
    override fun create(path: String): Muxer {
      val output = try {
        SeekableMuxerOutput.of(path)
      } catch (error: FileNotFoundException) {
        throw MuxerException("The video's file couldn't be opened", error)
      }
      return LocationFreeMuxer(
        Mp4Muxer.Builder(output).experimentalSetFreeSpaceAfterFileTypeBox(indexBytes).build(),
      )
    }

    override fun getSupportedSampleMimeTypes(trackType: Int): ImmutableList<String> =
      when (trackType) {
        C.TRACK_TYPE_VIDEO -> Mp4Muxer.SUPPORTED_VIDEO_SAMPLE_MIME_TYPES
        C.TRACK_TYPE_AUDIO -> Mp4Muxer.SUPPORTED_AUDIO_SAMPLE_MIME_TYPES
        else -> ImmutableList.of<String>()
      }

    // As Transformer's own factory for this writer answers.
    override fun supportsWritingNegativeTimestampsInEditList(): Boolean = true
  }
}
