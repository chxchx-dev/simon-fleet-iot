using System.Security.Cryptography;
namespace Simon.Fleet.Infrastructure;
public static class PasswordHasher {
    public static string Hash(string password) {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, 600_000, HashAlgorithmName.SHA256, 32);
        return Convert.ToBase64String(salt) + "." + Convert.ToBase64String(hash);
    }
    public static bool Verify(string password, string stored) {
        try {
            var parts=stored.Split('.'); if(parts.Length != 2) return false;
            var salt=Convert.FromBase64String(parts[0]); var expected=Convert.FromBase64String(parts[1]);
            if(salt.Length != 16 || expected.Length != 32) return false;
            return CryptographicOperations.FixedTimeEquals(expected, Rfc2898DeriveBytes.Pbkdf2(password,salt,600_000,HashAlgorithmName.SHA256,32));
        } catch(FormatException) { return false; }
    }
}
