package app.ovumcy.scrypt

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.SecretKeyFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.conscrypt.Conscrypt
import org.conscrypt.ScryptKeySpec

// The errors carry a code and a fixed text, never a cause: what a library puts
// into its message is not ours to vouch for, and the input is secret.
internal class ScryptParametersException :
  CodedException("ERR_SCRYPT_PARAMETERS", "Unsupported scrypt input or parameters", null)

internal class ScryptMemoryException :
  CodedException("ERR_SCRYPT_MEMORY", "Not enough memory for scrypt", null)

internal class ScryptUnavailableException :
  CodedException("ERR_SCRYPT_UNAVAILABLE", "scrypt is not available", null)

/**
 * scrypt (RFC 7914) of the Conscrypt copy that the app bundles.
 *
 * Conscrypt takes the password as text, so only ASCII bytes are accepted: they
 * mean the same as text and as bytes. The arrays held here are overwritten after
 * use; the copies that Conscrypt makes inside (a String and its bytes) and the
 * returned array stay until the garbage collector takes them.
 */
class OvumcyScryptModule : Module() {
  private val provider by lazy { Conscrypt.newProvider() }

  override fun definition() = ModuleDefinition {
    Name("OvumcyScrypt")

    // Not on the queue that Expo modules share: a run takes up to seconds, and
    // secure storage and the database would wait behind it.
    AsyncFunction("scryptAsync") Coroutine
      { password: ByteArray, salt: ByteArray, n: Int, r: Int, p: Int, length: Int ->
        withContext(Dispatchers.Default) { derive(password, salt, n, r, p, length) }
      }
  }

  private fun derive(
    password: ByteArray,
    salt: ByteArray,
    n: Int,
    r: Int,
    p: Int,
    length: Int
  ): ByteArray {
    var text = CharArray(0)
    try {
      if (!isAscii(password) || !areValid(n, r, p, length)) throw ScryptParametersException()
      text = CharArray(password.size) { password[it].toInt().toChar() }
      val factory = scryptFactory()
      try {
        return factory.generateSecret(ScryptKeySpec(text, salt, n, r, p, length * 8)).encoded
      } catch (error: RuntimeException) {
        // BoringSSL refuses valid parameters for one reason only, memory: over
        // Conscrypt's limit of 512 MiB, or an allocation that failed. Conscrypt
        // turns both into a plain RuntimeException; a subclass of it is a defect.
        if (error.javaClass != RuntimeException::class.java) throw ScryptUnavailableException()
        throw ScryptMemoryException()
      }
    } catch (_: OutOfMemoryError) {
      throw ScryptMemoryException()
    } catch (error: CodedException) {
      throw error
    } catch (_: Exception) {
      throw ScryptUnavailableException()
    } finally {
      text.fill('\u0000')
      password.fill(0)
    }
  }

  private fun scryptFactory(): SecretKeyFactory =
    try {
      SecretKeyFactory.getInstance("SCRYPT", provider)
    } catch (_: LinkageError) {
      throw ScryptUnavailableException()
    }

  private fun isAscii(bytes: ByteArray) = bytes.all { it >= 0 }

  // The bounds of BoringSSL's EVP_PBE_scrypt, checked first so that a failure
  // inside it can only mean memory.
  private fun areValid(n: Int, r: Int, p: Int, length: Int) =
    n >= 2 && (n and (n - 1)) == 0 &&
      r >= 1 && p >= 1 && r.toLong() * p < (1L shl 30) &&
      (r > 1 || n < (1 shl 16)) &&
      length in 1..1024
}
