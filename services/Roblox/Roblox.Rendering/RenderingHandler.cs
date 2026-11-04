// 10/31/2023 Halloween Special
// Open Source Replacement for game-server for Economy Simulator Revivals.
// Be sure to check out https://www.fossci.com for an actually good revival. Written by Aep obviously.

using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Xml.Linq;

namespace Roblox.Rendering
{
    public class RenderingHandler
    {
        private static string BaseUrl = "";
        public static string LuaScriptPath = "";
        public static string RccServicePath = "";
        private static Random RandomComponent = new Random();

        public static void Configure(string baseUrl, string rccPath, string luaScriptPath)
        {
            BaseUrl = baseUrl;
            RccServicePath = rccPath;
            LuaScriptPath = luaScriptPath;
        }

        // RCCService resolves ContentFolder relative to its working directory.
        // Launch from the RCC folder and wait until the SOAP port is accepting connections.
        private static async Task<Process> StartRccServiceAsync(int port)
        {
            var rccDirectory = Path.GetFullPath(RccServicePath);
            var executable = Path.Combine(rccDirectory, "RCCService.exe");
            var contentDirectory = Path.Combine(rccDirectory, "content");

            if (!File.Exists(executable))
                throw new FileNotFoundException("RCCService.exe was not found. Check Directories:RCCService.", executable);
            if (!Directory.Exists(contentDirectory))
                throw new DirectoryNotFoundException("RCCService content folder was not found: " + contentDirectory);

            var startInfo = new ProcessStartInfo
            {
                FileName = executable,
                WorkingDirectory = rccDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
            };
            startInfo.ArgumentList.Add("-console");
            startInfo.ArgumentList.Add("-port");
            startInfo.ArgumentList.Add(port.ToString());
            startInfo.ArgumentList.Add("-content");
            startInfo.ArgumentList.Add(contentDirectory);

            var process = Process.Start(startInfo)
                ?? throw new InvalidOperationException("Windows could not start RCCService.exe.");

            var deadline = DateTime.UtcNow.AddSeconds(20);
            while (DateTime.UtcNow < deadline)
            {
                if (process.HasExited)
                {
                    var exitCode = process.ExitCode;
                    process.Dispose();
                    throw new InvalidOperationException("RCCService exited during startup with code " + exitCode + ".");
                }

                using var probe = new TcpClient();
                try
                {
                    await probe.ConnectAsync(IPAddress.Loopback, port);
                    return process;
                }
                catch (SocketException)
                {
                    await Task.Delay(250);
                }
            }

            try
            {
                if (!process.HasExited) process.Kill(true);
            }
            finally
            {
                process.Dispose();
            }
            throw new TimeoutException("RCCService did not open its SOAP port " + port + " within 20 seconds.");
        }

        private static void StopRccService(Process process)
        {
            try
            {
                if (!process.HasExited) process.Kill(true);
                process.WaitForExit(5000);
            }
            catch (InvalidOperationException) { }
            finally
            {
                process.Dispose();
            }
        }
        
        public static async Task<string> SendRequestToRcc(string URL, string XML, string SOAPAction)
        {
            using (HttpClient RccHttpClient = new HttpClient())
            {
                RccHttpClient.DefaultRequestHeaders.Add("SOAPAction", $"http://economysimulator.com/{SOAPAction}");
                HttpContent XMLContent = new StringContent(XML, Encoding.UTF8, "text/xml");
                try
                {
                    HttpResponseMessage RccHttpClientPost = await RccHttpClient.PostAsync(URL, XMLContent);
                    string RccHttpClientResponse = await RccHttpClientPost.Content.ReadAsStringAsync();
                    if (!RccHttpClientPost.IsSuccessStatusCode)
                    {
                        Console.WriteLine($"[RCCSendRequest] Recieved not OK status request: {RccHttpClientPost.StatusCode}, full response: {RccHttpClientResponse}");
                    }
                    XDocument Doc = XDocument.Parse(RccHttpClientResponse);
                    XNamespace ns1 = "http://economysimulator.com/";
                    XElement Element = Doc.Descendants(ns1 + "value").FirstOrDefault()!;
                    string LuaValue = Element.Value ?? "";
                    return LuaValue;
                }
                catch (Exception e)
                {
                    Console.WriteLine($"[RCCSendRequest] Failed to send request to RCC: {e}");
                }
            }
            return "FAILURE"; // failure
        }
        
        public static async Task<string> RequestHatThumbnail(long assetId, int JobExpiration)
        {
            string assetUrl = $"{BaseUrl}/asset/?id={assetId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Hat.lua");
            string finalScript = originalScript.Replace
                ("%assetUrl%", $@"""{assetUrl}""").Replace
                ("%fileExtension%", $@"""png""").Replace
                ("%x%", @"""1680""").Replace
                ("%y%", @"""1680""").Replace
                ("%baseUrl%", $@"""{BaseUrl}/""");
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }
        
        public static async Task<string> RequestMeshThumbnail(long assetId, int JobExpiration)
        {
            string assetUrl = $"{BaseUrl}/asset/?id={assetId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Mesh.lua");
            string finalScript = originalScript.Replace
                ("%assetUrl%", $@"""{assetUrl}""").Replace
                ("%fileExtension%", $@"""png""").Replace
                ("%x%", @"""1260""").Replace
                ("%y%", @"""1260""").Replace
                ("%baseUrl%", $@"""{BaseUrl}/""");
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""hhttp://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }
        
        public static async Task<string> RequestImageThumbnail(long assetId, int JobExpiration, bool isFace = false)
        {
            string assetUrl = $"{BaseUrl}/asset/?id={assetId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            int x = isFace ? 1680 : 600;
            int y = isFace ? 1680 : 600;

            string originalScript = File.ReadAllText($"{LuaScriptPath}{(isFace ? "Decal" : "Image")}.lua");
            string finalScript = originalScript.Replace
                ("%assetUrl%", $@"""{assetUrl}""").Replace
                ("%fileExtension%", $@"""png""").Replace
                ("%x%", @$"""{x}""").Replace
                ("%y%", @$"""{y}""").Replace
                ("%baseUrl%", $@"""{BaseUrl}/""").Replace(
                "%isFace%", isFace.ToString().ToLower());
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }
        
        public static async Task<string> RequestPlaceRender(long assetId, int JobExpiration, int x, int y)
        {
            string assetUrl = $"{BaseUrl}/asset/?id={assetId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Place.lua");
            string finalScript = originalScript.Replace
                ("%assetUrl%", $@"""{assetUrl}""").Replace
                ("%fileExtension%", $@"""png""").Replace
                ("%x%", $@"""{x}""").Replace
                ("%y%", $@"""{y}""").Replace
                ("%baseUrl%", $@"""{BaseUrl}/""").Replace
                ("%universeId%", $@"""{assetId}""");
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }
        
        public static async Task<string> RequestClothingRender(long assetId, int JobExpiration)
        {
            string assetUrl = $"{BaseUrl}/asset/?id={assetId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Clothing.lua");
            string finalScript = originalScript.Replace
                ("%assetUrl%", $@"""{assetUrl}""").Replace
                ("%fileExtension%", $@"""png""").Replace
                ("%x%", $@"""{1680}""").Replace
                ("%y%", $@"""{1680}""").Replace
                ("%baseUrl%", $@"""{BaseUrl}/""").Replace
                ("%mannequinId%", $@"""{1785197}""");
            
            Console.WriteLine();
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }

        public static async Task<string> RequestHeadRender(long assetId, int JobExpiration)
        {
            string assetUrl = $"{BaseUrl}/asset/?id={assetId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Head.lua");
            string finalScript = originalScript.Replace
                ("%assetUrl%", $@"""{assetUrl}""").Replace
                ("%fileExtension%", $@"""png""").Replace
                ("%x%", $@"""{1680}""").Replace
                ("%y%", $@"""{1680}""").Replace
                ("%baseUrl%", $@"""{BaseUrl}/""").Replace
                ("%mannequinId%", $@"""{1785197}""");
            
            Console.WriteLine();
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }

        public static async Task<string> RequestPlayerThumbnail(long userId, int JobExpiration)
        {
            string characterAppearanceUrl = $"{BaseUrl}/Asset/CharacterFetch.ashx?userId={userId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Avatar.lua");
            string finalScript = originalScript.Replace
                ("%baseUrl%", $@"""{BaseUrl}""").Replace
                ("%characterAppearanceUrl%", $@"""{characterAppearanceUrl}""").Replace
                ("%fileExtension%", @"""png""").Replace
                ("%x%", "840").Replace
                ("%y%", "840");
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            Console.WriteLine(result);
            StopRccService(renderRcc);
            return result;
        }
        
        public static async Task<string> RequestHeadshotThumbnail(long userId, int JobExpiration)
        {
            string characterAppearanceUrl = $"{BaseUrl}/Asset/CharacterFetch.ashx?userId={userId}";
            int RCCPort = RandomComponent.Next(10000, 25000);
            Process renderRcc = await StartRccServiceAsync(RCCPort);

            string originalScript = File.ReadAllText($"{LuaScriptPath}Closeup.lua");
            string finalScript = originalScript.Replace
                ("%baseUrl%", $@"""{BaseUrl}""").Replace
                ("%characterAppearanceUrl%", $@"""{characterAppearanceUrl}""").Replace
                ("%fileExtension%", @"""png""").Replace
                ("%x%", "720").Replace
                ("%y%", "720").Replace
                ("%quadratic%", "true").Replace
                ("%baseHatZoom%", "40").Replace
                ("%maxHatZoom%", "60").Replace
                ("%cameraOffsetX%", "0").Replace
                ("%cameraOffsetY%", "0");
            
            string XML = $@"<?xml version=""1.0"" encoding=""utf-8""?>
            <soap:Envelope xmlns:xsi=""http://www.w3.org/2001/XMLSchema-instance""
               xmlns:xsd=""http://www.w3.org/2001/XMLSchema""
               xmlns:soap=""http://schemas.xmlsoap.org/soap/envelope/"">
                <soap:Body>
                    <BatchJobEx xmlns=""http://economysimulator.com/"">
                        <job>
                            <id>{Guid.NewGuid().ToString()}</id>
                            <category>1</category>
                            <cores>1</cores>
                            <expirationInSeconds>{JobExpiration}</expirationInSeconds>
                        </job>
                        <script>
                            <name>{Guid.NewGuid().ToString()}</name>
                            <script>
                                <![CDATA[
                                {finalScript}
                                ]]>
                            </script>
                        </script>
                    </BatchJobEx>
                </soap:Body>
            </soap:Envelope>";
            
            string result = await SendRequestToRcc($"http://127.0.0.1:{RCCPort}", XML, "BatchJobEx");
            StopRccService(renderRcc);
            return result;
        }
    }
}