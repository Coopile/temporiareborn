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
                // Render should provide this as a Secret File or environment variable.
                // Never bake signing keys into the Docker image.
                var privateKeyBase64 = Environment.GetEnvironmentVariable("PRIVATE_KEY_BLOB");
                if (string.IsNullOrWhiteSpace(privateKeyBase64))
                {
                    var keyPath = Environment.GetEnvironmentVariable("PRIVATE_KEY_BLOB_PATH");
                    if (string.IsNullOrWhiteSpace(keyPath))
                        keyPath = Path.Combine(AppContext.BaseDirectory, "PrivateKeyBlob.txt");

                    if (!System.IO.File.Exists(keyPath))
                    {
                        throw new FileNotFoundException(
                            "Signing key is missing. Configure the PRIVATE_KEY_BLOB environment variable " +
                            "or mount a Render Secret File and set PRIVATE_KEY_BLOB_PATH to its path.");
                    }

                    privateKeyBase64 = System.IO.File.ReadAllText(keyPath);
                }

                byte[] privateKeyBlob = Convert.FromBase64String(privateKeyBase64.Trim());

                _shaCsp = SHA1.Create();
                _rsaCsp = new RSACryptoServiceProvider();
                _rsaCsp.ImportCspBlob(privateKeyBlob);
            }
            catch (Exception ex)
            {
                // Do not include key contents or other secret material in startup logs.
                throw new Exception("Error setting up SignatureController: " + ex.Message, ex);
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