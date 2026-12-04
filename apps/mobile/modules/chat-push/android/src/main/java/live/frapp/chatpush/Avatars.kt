package live.frapp.chatpush

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.util.Log
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * The picture a chat push shows for its sender: their profile photo, or their
 * initials on a neutral circle when they have none or it fails to load.
 * The initials follow the app's own rule, `faceInitials` in
 * `packages/validation/src/component-words.ts`.
 */
internal object Avatars {
  private const val TAG = "FrappChatPush"

  /** How long the photo may take to connect and to arrive, each. */
  private const val TIMEOUT_MS = 5_000

  /** Profile photos are small; anything bigger is not one. */
  private const val MAX_BYTES = 4 * 1024 * 1024

  /** Square side in pixels: large enough for the conversation avatar. */
  private const val SIDE_PX = 192

  /** The initials circle's fill: a neutral slate that white letters read on. */
  private const val INITIALS_FILL = 0xFF3D424D.toInt()

  /** The sender's photo as a square, or null when [url] is null or it fails. */
  fun photo(url: String?): Bitmap? {
    if (url == null) return null
    return try {
      val bytes = download(url) ?: return null
      decodeSquare(bytes)
    } catch (e: Exception) {
      Log.w(TAG, "Sender photo failed to load", e)
      null
    }
  }

  /**
   * The sender's initials on a circle, or null for a name with nothing to draw.
   * Android crops a person's icon to a circle itself; the circle here is so the
   * shortcut and pre-conversation layouts, which may not, look the same.
   */
  fun initials(name: String): Bitmap? {
    val letters = initialsOf(name)
    if (letters.isEmpty()) return null
    val bitmap = Bitmap.createBitmap(SIDE_PX, SIDE_PX, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val half = SIDE_PX / 2f
    canvas.drawCircle(
      half,
      half,
      half,
      Paint(Paint.ANTI_ALIAS_FLAG).apply { color = INITIALS_FILL },
    )
    val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFFFFFFFF.toInt()
      textSize = SIDE_PX * 0.4f
      textAlign = Paint.Align.CENTER
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    // Centre the letters on the circle's middle, not on their baseline.
    val baseline = half - (text.descent() + text.ascent()) / 2f
    canvas.drawText(letters, half, baseline, text)
    return bitmap
  }

  /**
   * The apps' own rule, `faceInitials` in `packages/validation/src/component-words.ts`:
   * the first character of each of the first two words, upper-cased, so a
   * person is the same letters on the push as in the app.
   */
  fun initialsOf(name: String): String =
    name.trim()
      .split(*WHITESPACE)
      .filter { it.isNotEmpty() }
      .take(2)
      .joinToString("") { word ->
        String(Character.toChars(word.codePointAt(0))).uppercase()
      }

  /** What JavaScript's `\s` splits on, so the words match `faceInitials`'. */
  private val WHITESPACE = arrayOf(
    " ", "\t", "\n", "\r", "\u000B", "\u000C", " ", " ",
    " ", " ", " ", " ", " ", " ", " ",
    " ", " ", " ", " ", " ", " ", " ",
    " ", "　", "﻿",
  )

  private fun download(url: String): ByteArray? {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      connection.instanceFollowRedirects = true
      if (connection.responseCode !in 200..299) return null
      if (connection.contentLengthLong > MAX_BYTES) return null
      val out = ByteArrayOutputStream()
      connection.inputStream.use { input ->
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          out.write(buffer, 0, read)
          if (out.size() > MAX_BYTES) return null
        }
      }
      return out.toByteArray()
    } finally {
      connection.disconnect()
    }
  }

  /** Decodes at about [SIDE_PX], then centre-crops and scales to a square. */
  private fun decodeSquare(bytes: ByteArray): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    var sample = 1
    while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= SIDE_PX) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(
      bytes,
      0,
      bytes.size,
      BitmapFactory.Options().apply { inSampleSize = sample },
    ) ?: return null
    val side = minOf(decoded.width, decoded.height)
    val square = Bitmap.createBitmap(
      decoded,
      (decoded.width - side) / 2,
      (decoded.height - side) / 2,
      side,
      side,
    )
    return if (side == SIDE_PX) square else Bitmap.createScaledBitmap(square, SIDE_PX, SIDE_PX, true)
  }
}
