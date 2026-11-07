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
            string? keyBlobBase64 = Environment.GetEnvironmentVariable("PRIVATE_KEY_BLOB");

            if (string.IsNullOrWhiteSpace(keyBlobBase64))
            {
                const string localKeyPath = "PrivateKeyBlob.txt";
                if (System.IO.File.Exists(localKeyPath))
                    keyBlobBase64 = System.IO.File.ReadAllText(localKeyPath).Trim();
            }

            // Allow the website to start without optional response signing configured.
            if (string.IsNullOrWhiteSpace(keyBlobBase64))
                return;

            try
            {
                byte[] privateKeyBlob = Convert.FromBase64String(keyBlobBase64.Trim());
                var rsa = new RSACryptoServiceProvider();
                rsa.ImportCspBlob(privateKeyBlob);
                _shaCsp = SHA1.Create();
                _rsaCsp = rsa;
            }
            catch (Exception ex)
            {
                throw new Exception("Error setting up SignatureController. Check PRIVATE_KEY_BLOB is a Base64-encoded RSA CSP private key blob: " + ex.Message);
            }
        }

        private static void EnsureConfigured()
        {
            if (_rsaCsp == null || _shaCsp == null)
                throw new InvalidOperationException("Response signing is not configured. Set the PRIVATE_KEY_BLOB secret on the backend service.");
        }

        public static string SignJsonResponseForClientFromPrivateKey(dynamic JSONToSign)
        {
            EnsureConfigured();
            string format = "--rbxsig%{0}%{1}";
            string json = JsonConvert.SerializeObject(JSONToSign);
            string script = Environment.NewLine + json;
            byte[] signature = _rsaCsp!.SignData(Encoding.Default.GetBytes(script), _shaCsp!);
            return String.Format(format, Convert.ToBase64String(signature), script);
        }

        public static string SignStringResponseForClientFromPrivateKey(string stringToSign, bool bUseRbxSig = false)
        {
            EnsureConfigured();
            byte[] signature = _rsaCsp!.SignData(Encoding.Default.GetBytes(stringToSign), _shaCsp!);
            if (bUseRbxSig)
            {
                string script = Environment.NewLine + stringToSign;
                return String.Format("--rbxsig%{0}%{1}", Convert.ToBase64String(signature), script);
            }
            return Convert.ToBase64String(signature);
        }
    }
}