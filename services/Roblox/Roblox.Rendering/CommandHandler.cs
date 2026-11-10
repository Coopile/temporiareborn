using System.Buffers;
using System.Diagnostics;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Web;
using Roblox.Logging;

namespace Roblox.Rendering
{
    public static class CommandHandler
    {
        private static System.Threading.Mutex mux { get; set; } = new();
        private static ClientWebSocket? ws { get; set; }
        private static Dictionary<string, Func<RenderResponse<Stream>,int>> resultListeners { get; } = new();
        private static Uri wsUrl { get; set; }
        private static readonly SemaphoreSlim sendLock = new(1, 1);

        public static void Configure(string baseUrl, string authorization)
        {
            if (string.IsNullOrWhiteSpace(baseUrl))
                throw new ArgumentException("Render:BaseUrl must be a WebSocket URL.", nameof(baseUrl));
            if (string.IsNullOrWhiteSpace(authorization))
                throw new ArgumentException("GameServerAuthorization is required for the PC RCC host.", nameof(authorization));
            if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri) ||
                (baseUri.Scheme != Uri.UriSchemeWs && baseUri.Scheme != Uri.UriSchemeWss))
                throw new ArgumentException("Render:BaseUrl must use ws:// or wss://.", nameof(baseUrl));

            var builder = new UriBuilder(baseUri);
            var query = HttpUtility.ParseQueryString(builder.Query);
            query["key"] = authorization;
            builder.Query = query.ToString();
            wsUrl = builder.Uri;

            _ = Task.Run(ConnectionManager);
        }

        private static async Task ListenForMessages()
        {
            var socket = ws;
            if (socket == null)
                return;

            using var memory = MemoryPool<byte>.Shared.Rent(1024 * 1024);
            using var message = new MemoryStream();

            while (socket.State == WebSocketState.Open)
            {
                try
                {
                    var result = await socket.ReceiveAsync(memory.Memory, CancellationToken.None);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        Console.WriteLine("[info] Render websocket closed. Re-opening...");
                        return;
                    }

                    if (result.MessageType != WebSocketMessageType.Text)
                    {
                        message.SetLength(0);
                        continue;
                    }

                    message.Write(memory.Memory.Span.Slice(0, result.Count));
                    if (message.Length > 64L * 1024 * 1024)
                        throw new InvalidOperationException("Render websocket response exceeded the 64 MB limit.");
                    if (!result.EndOfMessage)
                        continue;

                    var msg = Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length);
                    message.SetLength(0);

                    Console.WriteLine("got ws message. result={0}", msg.Length > 75 ? msg.Substring(0, 75) + "..." : msg);
                    var decoded = JsonSerializer.Deserialize<RenderResponse<string>>(msg);
                    if (decoded == null || string.IsNullOrWhiteSpace(decoded.id))
                    {
                        Console.WriteLine("Got invalid WS message - it was null or had no id");
                        continue;
                    }

                    var newResponse = new RenderResponse<Stream>()
                    {
                        id = decoded.id,
                        status = decoded.status,
                        data = decoded.data == null ? null : new MemoryStream(Convert.FromBase64String(decoded.data)),
                    };

                    mux.WaitOne();
                    try
                    {
                        if (resultListeners.TryGetValue(decoded.id, out var listener))
                        {
                            resultListeners.Remove(decoded.id);
                            listener(newResponse);
                        }
                        else
                        {
                            Console.WriteLine("[warning] got message for item without listener. id = {0}", decoded.id);
                        }
                    }
                    finally
                    {
                        mux.ReleaseMutex();
                    }
                }
                catch (Exception e)
                {
                    Console.WriteLine("Got error in ws connection {0}", e.Message);
                    throw;
                }
            }
        }
        
        private static async Task ConnectionManager()
        {
            while (true)
            {
                try
                {
                    ClientWebSocket socket;
                    mux.WaitOne();
                    try
                    {
                        if (ws == null || ws.State is WebSocketState.Aborted or WebSocketState.Closed or WebSocketState.None or WebSocketState.CloseReceived or WebSocketState.CloseSent)
                        {
                            ws?.Dispose();
                            ws = new ClientWebSocket();
                        }
                        socket = ws;
                    }
                    finally
                    {
                        mux.ReleaseMutex();
                    }

                    if (socket.State != WebSocketState.Open)
                    {
                        Console.WriteLine("[info] connecting PC RCC WebSocket host at {0}", wsUrl.Host);
                        await socket.ConnectAsync(wsUrl, CancellationToken.None);
                    }

                    await ListenForMessages();
                }
                catch (Exception e)
                {
                    Console.WriteLine("[info] ConnectionManager got error in ws connection {0}", e.Message);
                    await Task.Delay(TimeSpan.FromSeconds(5));
                }
            }
        }

        private static async Task<RenderResponse<Stream>> SendCommand(string command, IEnumerable<dynamic> arguments, CancellationToken? cancellationToken)
        {
            if (wsUrl == null)
                throw new InvalidOperationException("The PC RCC render host is not configured. Set Render:BaseUrl on the backend.");

            var id = Guid.NewGuid().ToString();
            var cmd = new RenderRequest()
            {
                command = command,
                args = arguments,
                id = id,
            };
            var res = new TaskCompletionSource<RenderResponse<Stream>>(TaskCreationOptions.RunContinuationsAsynchronously);
            var responseMutex = new Mutex();
            
            // Setup listener
            mux.WaitOne();
            resultListeners[id] = stream =>
            {
                Console.WriteLine("[info] SendCommand() over");
                lock (responseMutex)
                {
                    res.SetResult(stream);
                }

                return 0; 
            };
            mux.ReleaseMutex();
            // Send message
            var bits = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(cmd));
            var connectionWaitStarted = DateTime.UtcNow;
            while (ws is not {State: WebSocketState.Open})
            {
                if (cancellationToken is { IsCancellationRequested: true })
                    throw new TaskCanceledException();

                if (DateTime.UtcNow - connectionWaitStarted > TimeSpan.FromMinutes(2))
                    throw new TimeoutException("The PC RCC render host did not connect within two minutes.");

                Writer.Info(LogGroup.GeneralRender, "PC RCC WebSocket is not available; retrying.");
                await Task.Delay(TimeSpan.FromSeconds(5), cancellationToken ?? CancellationToken.None);
            }
            var token = cancellationToken ?? CancellationToken.None;
            try
            {
                var connectionWaitStarted = DateTime.UtcNow;
                while (ws is not { State: WebSocketState.Open })
                {
                    token.ThrowIfCancellationRequested();
                    if (DateTime.UtcNow - connectionWaitStarted > TimeSpan.FromMinutes(2))
                        throw new TimeoutException("The PC RCC render host did not connect within two minutes.");

                    Writer.Info(LogGroup.GeneralRender, "PC RCC WebSocket is not available; retrying.");
                    await Task.Delay(TimeSpan.FromSeconds(2), token);
                }

                await sendLock.WaitAsync(token);
                try
                {
                    var socket = ws;
                    if (socket is not { State: WebSocketState.Open })
                        throw new WebSocketException("The PC RCC WebSocket disconnected before the command could be sent.");
                    await socket.SendAsync(bits, WebSocketMessageType.Text, true, token);
                }
                finally
                {
                    sendLock.Release();
                }

                using var register = token.Register(() =>
                {
                    mux.WaitOne();
                    try
                    {
                        resultListeners.Remove(id);
                    }
                    finally
                    {
                        mux.ReleaseMutex();
                    }

                    lock (responseMutex)
                    {
                        if (res.TrySetCanceled(token) && command != "Cancel")
                        {
                            _ = Task.Run(async () =>
                            {
                                try
                                {
                                    await SendCommand("Cancel", new List<dynamic> { id }, CancellationToken.None);
                                }
                                catch (Exception cancelError)
                                {
                                    Writer.Info(LogGroup.GeneralRender, "Could not send render cancellation: {0}", cancelError.Message);
                                }
                            });
                        }
                    }
                });

                return await res.Task;
            }
            finally
            {
                mux.WaitOne();
                try
                {
                    resultListeners.Remove(id);
                }
                finally
                {
                    mux.ReleaseMutex();
                }
            }
        }
        
        
        private static async Task<Stream> SendCmdWithErrHandlingAsync(string cmd, IEnumerable<dynamic> arguments, CancellationToken? cancellationToken = null)
        {
            var result = await SendCommand(cmd, arguments, cancellationToken);
            if (result.status != 200) throw new Exception("Render failed with status = " + result.status);
            if (result.data == null) throw new Exception("Null stream returned from SendCommand");
            return result.data;
        }

        public static async Task<Stream> RequestPlayerThumbnail(AvatarData data, CancellationToken? cancellationToken = null)
        {
            if (data.playerAvatarType != "R6")
                throw new Exception("Invalid PlayerAvatarType");
            
            // todo: do we need to get assetTypeId here, or can we just expect caller to get it for us?
            var w = new Stopwatch();
            w.Start();
            
            var result = await SendCommand("GenerateThumbnail",
                new List<dynamic> {data}, cancellationToken);
            w.Stop();
            if (result.status != 200 || result.data == null)
            {
                if (result.data == null && result.status == 200)
                    Roblox.Metrics.RenderMetrics.ReportRenderAvatarThumbnailFailureDueToNullBody(data.userId);
                Roblox.Metrics.RenderMetrics.ReportRenderAvatarThumbnailFailure(data.userId);
                throw new Exception("Render failed with status = " + result.status);
            }
            Metrics.RenderMetrics.ReportRenderAvatarThumbnailTime(data.userId, w.ElapsedMilliseconds);
            return result.data;
        }

        public static async Task<Stream> RequestPlayerHeadshot(AvatarData data, CancellationToken? cancellationToken = null)
        {
            if (data.playerAvatarType != "R6")
                throw new Exception("Invalid PlayerAvatarType");
            
            // todo: do we need to get assetTypeId here, or can we just expect caller to get it for us?
            return await SendCmdWithErrHandlingAsync("GenerateThumbnailHeadshot", new List<dynamic> {data}, cancellationToken);
        }

        public static async Task<Stream> RequestTextureThumbnail(long assetId, int assetTypeId, CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("GenerateThumbnailTexture", new List<dynamic>
            {
                assetId, 
                assetTypeId
            }, cancellationToken);
        }
        
        public static async Task<Stream> RequestAssetThumbnail(long assetId, CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("GenerateThumbnailAsset", new List<dynamic>
            {
                assetId, 
            }, cancellationToken);
        }
        
        public static async Task<Stream> RequestAssetMesh(long assetId, CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("GenerateThumbnailMesh", new List<dynamic>
            {
                assetId, 
            }, cancellationToken);
        }

        public static async Task<Stream> RequestPlaceConversion(string base64EncodedPlace, CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("ConvertRobloxPlace", new List<dynamic>
            {
                base64EncodedPlace, 
            }, cancellationToken);
        }

        public static async Task<Stream> RequestHatConversion(string base64EncodedHat,
            CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("ConvertHat", new List<dynamic>()
            {
                base64EncodedHat,
            }, cancellationToken);
        }
        
        public static async Task<Stream> RequestAssetGame(long assetId, int x, int y, CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("GenerateThumbnailGame", new List<dynamic>
            {
                assetId,
                x,
                y,
            }, cancellationToken);
        }

        public static async Task<Stream> RequestAssetTeeShirt(long assetId, long contentId, CancellationToken? cancellationToken = null)
        {
            return await SendCmdWithErrHandlingAsync("GenerateThumbnailTeeShirt", new List<dynamic>
            {
                assetId,
                contentId,
            }, cancellationToken);
        }
    }
}

