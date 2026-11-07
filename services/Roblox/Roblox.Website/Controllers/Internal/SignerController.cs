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
        
        public static void Setup()
        {
            try
            {
                // Render Docker services expose uploaded secret files at /etc/secrets.
                // Keep PRIVATE_KEY_BLOB_PATH configurable for other deployment environments.
                var privateKeyPath = Environment.GetEnvironmentVariable("PRIVATE_KEY_BLOB_PATH");
                if (string.IsNullOrWhiteSpace(privateKeyPath))
                {
                    var renderSecretPath = Path.Combine("/etc/secrets", "PrivateKeyBlob.txt");
                    privateKeyPath = System.IO.File.Exists(renderSecretPath)
                        ? renderSecretPath
                        : Path.Combine(AppContext.BaseDirectory, "PrivateKeyBlob.txt");
                }

                if (!System.IO.File.Exists(privateKeyPath) && System.IO.File.Exists("PrivateKeyBlob.txt"))
                    privateKeyPath = "PrivateKeyBlob.txt";

                if (!System.IO.File.Exists(privateKeyPath))
                {
                    throw new FileNotFoundException(
                        "Private signing key not found. Add a Render Secret File named PrivateKeyBlob.txt, or set PRIVATE_KEY_BLOB_PATH to its mounted path.",
                        privateKeyPath);
                }

                byte[] privateKeyBlob = Convert.FromBase64String(System.IO.File.ReadAllText(privateKeyPath).Trim());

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