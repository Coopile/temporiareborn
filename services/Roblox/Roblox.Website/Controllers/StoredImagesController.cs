using Microsoft.AspNetCore.Mvc;
using Roblox.Services;

namespace Roblox.Website.Controllers;

[ApiController]
[Route("/images")]
public class StoredImagesController : ControllerBase
{
    private static bool IsAllowedFileName(string fileName)
    {
        return !string.IsNullOrWhiteSpace(fileName) &&
               fileName.Length <= 180 &&
               fileName.EndsWith(".png", StringComparison.OrdinalIgnoreCase) &&
               !fileName.Contains("..", StringComparison.Ordinal) &&
               fileName.All(character =>
                   char.IsLetterOrDigit(character) || character is '-' or '_' or '.');
    }

    [HttpGet("thumbnails/{fileName}")]
    public async Task<IActionResult> GetThumbnail(string fileName)
    {
        if (!IsAllowedFileName(fileName) || !SupabaseStorage.IsConfigured)
            return NotFound();

        var image = await SupabaseStorage.DownloadAsync("thumbnails/" + fileName);
        if (image == null)
            return NotFound();

        Response.Headers.CacheControl = "public,max-age=31536000,immutable";
        return File(image, "image/png");
    }

    [HttpGet("groups/{fileName}")]
    public async Task<IActionResult> GetGroupIcon(string fileName)
    {
        if (!IsAllowedFileName(fileName) || !SupabaseStorage.IsConfigured)
            return NotFound();

        var image = await SupabaseStorage.DownloadAsync("group-icons/" + fileName);
        if (image == null)
            return NotFound();

        Response.Headers.CacheControl = "public,max-age=31536000,immutable";
        return File(image, "image/png");
    }
}
