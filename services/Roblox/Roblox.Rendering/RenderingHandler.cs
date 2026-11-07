// Temporia rendering placeholder.
// RCCService is intentionally disabled. These methods return a failure marker so
// callers can fall back to their existing thumbnail/default-image behavior.
namespace Roblox.Rendering
{
    public class RenderingHandler
    {
        public static string LuaScriptPath = "";
        public static string RccServicePath = "";

        public static void Configure(string baseUrl, string rccPath, string luaScriptPath)
        {
            // Rendering is disabled until a supported renderer is implemented.
        }

        private static Task<string> Disabled(string operation)
        {
            Console.WriteLine("[Rendering] {0} is unavailable: rendering is disabled.", operation);
            return Task.FromResult("FAILURE");
        }

        public static Task<string> SendRequestToRcc(string URL, string XML, string SOAPAction)
            => Disabled("RCC request");

        public static Task<string> RequestHatThumbnail(long assetId, int JobExpiration)
            => Disabled("hat thumbnail");

        public static Task<string> RequestMeshThumbnail(long assetId, int JobExpiration)
            => Disabled("mesh thumbnail");

        public static Task<string> RequestImageThumbnail(long assetId, int JobExpiration, bool isFace = false)
            => Disabled("image thumbnail");

        public static Task<string> RequestPlaceRender(long assetId, int JobExpiration, int x, int y)
            => Disabled("place render");

        public static Task<string> RequestClothingRender(long assetId, int JobExpiration)
            => Disabled("clothing render");

        public static Task<string> RequestHeadRender(long assetId, int JobExpiration)
            => Disabled("head render");

        public static Task<string> RequestPlayerThumbnail(long userId, int JobExpiration)
            => Disabled("player thumbnail");

        public static Task<string> RequestHeadshotThumbnail(long userId, int JobExpiration)
            => Disabled("headshot thumbnail");
    }
}
