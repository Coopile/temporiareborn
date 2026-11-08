using Microsoft.AspNetCore.Mvc;
using System.Security.Cryptography;
using System.Text;
using Newtonsoft.Json;

namespace Roblox.Website.Controllers.Internal
{
    public class SignatureController : ControllerBase
    {
        private static RSACryptoServiceProvider? _rsaCsp;
        private static SHA1? _shaCsp;
        
        private static string ResolvePrivateKeyPath()
        {
            var configuredPath = Environment.GetEnvironmentVariable("PRIVATE_KEY_BLOB_PATH");
            if (!string.IsNullOrWhiteSpace(configuredPath) && System.IO.File.Exists(configuredPath))
                return configuredPath;

            var directCandidates = new[]
            {
                Path.Combine("/etc/secrets", "PrivateKeyBlob.txt"),
                Path.Combine(AppContext.BaseDirectory, "PrivateKeyBlob.txt"),
                Path.Combine(Environment.CurrentDirectory, "PrivateKeyBlob.txt"),
                "PrivateKeyBlob.txt",
            };

            foreach (var candidate in directCandidates)
            {
                if (System.IO.File.Exists(candidate))
                    return candidate;
            }

            // Render Docker secret files are mounted under /etc/secrets. Match the
            // filename without case sensitivity and report only filenames if missing.
            if (Directory.Exists("/etc/secrets"))
            {
                var mountedFiles = Directory.GetFiles("/etc/secrets", "*", SearchOption.AllDirectories);
                var matchingFile = mountedFiles.FirstOrDefault(file =>
                    string.Equals(Path.GetFileName(file), "PrivateKeyBlob.txt", StringComparison.OrdinalIgnoreCase));

                if (matchingFile != null)
                    return matchingFile;

                var availableNames = mountedFiles.Length == 0
                    ? "(directory is empty)"
                    : string.Join(", ", mountedFiles.Select(Path.GetFileName));

                throw new FileNotFoundException(
                    "Private signing key was not found. /etc/secrets exists, but does not contain a file named PrivateKeyBlob.txt. " +
                    "Mounted secret filenames: " + availableNames +
                    ". Set PRIVATE_KEY_BLOB_PATH if the key uses a different filename.");
            }

            throw new FileNotFoundException(
                "Private signing key was not found. The /etc/secrets directory does not exist in this container. " +
                "Confirm the secret file is attached to the Temporia Backend service.");
        }

        public static void Setup()
        {
            try
            {
                var privateKeyPath = ResolvePrivateKeyPath();
                var privateKeyContents = System.IO.File.ReadAllText(privateKeyPath).Trim();
                byte[] privateKeyBlob = Convert.FromBase64String(privateKeyContents);

                _shaCsp = SHA1.Create();
                _rsaCsp = new RSACryptoServiceProvider();

                _rsaCsp.ImportCspBlob(privateKeyBlob);
            }
            catch (Exception ex)
            {
                throw new Exception("Error setting up SignatureController: " + ex.Message);
            }
        }

        public static string SignJsonResponseForClientFromPrivateKey(dynamic JSONToSign)
        {
            string format = "--rbxsig%{0}%{1}";

            string json = JsonConvert.SerializeObject(JSONToSign);
            string script = Environment.NewLine + json;
            byte[] signature = _rsaCsp!.SignData(Encoding.Default.GetBytes(script), _shaCsp!);

            return String.Format(format, Convert.ToBase64String(signature), script);
        }

        public static string SignStringResponseForClientFromPrivateKey(string stringToSign, bool bUseRbxSig = false)
        {
            if (bUseRbxSig)
            {
                string format = "--rbxsig%{0}%{1}";

                byte[] signature = _rsaCsp!.SignData(Encoding.Default.GetBytes(stringToSign), _shaCsp!);
                string script = Environment.NewLine + stringToSign;

                return String.Format(format, Convert.ToBase64String(signature), script);
            }
            else
            {
                byte[] signature = _rsaCsp!.SignData(Encoding.Default.GetBytes(stringToSign), _shaCsp!);
                return Convert.ToBase64String(signature);
            }
        }
    }
}