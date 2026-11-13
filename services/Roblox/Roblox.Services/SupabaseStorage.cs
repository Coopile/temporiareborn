using System.Net;
using System.Net.Http.Headers;
using Roblox;

namespace Roblox.Services;

/// <summary>
/// Server-side access to a private Supabase Storage bucket.
/// The service-role key must only be configured as a backend secret.
/// </summary>
public static class SupabaseStorage
{
    private static readonly HttpClient Client = new()
    {
        Timeout = TimeSpan.FromMinutes(2),
    };

    public static bool IsConfigured =>
        !string.IsNullOrWhiteSpace(Configuration.SupabaseUrl) &&
        !string.IsNullOrWhiteSpace(Configuration.SupabaseServiceRoleKey) &&
        !string.IsNullOrWhiteSpace(Configuration.SupabaseStorageBucket);

    private static string BuildObjectUrl(string objectPath)
    {
        if (!IsConfigured)
            throw new InvalidOperationException("Supabase Storage is not configured.");

        if (string.IsNullOrWhiteSpace(objectPath) ||
            objectPath.StartsWith("/", StringComparison.Ordinal) ||
            objectPath.Split('/').Any(part => part is "" or "." or ".."))
        {
            throw new ArgumentException("Invalid Supabase Storage object path.", nameof(objectPath));
        }

        var bucket = Uri.EscapeDataString(Configuration.SupabaseStorageBucket);
        var escapedPath = string.Join("/", objectPath.Split('/').Select(Uri.EscapeDataString));
        return $"{Configuration.SupabaseUrl.TrimEnd('/')}/storage/v1/object/{bucket}/{escapedPath}";
    }

    private static void AddAuthorization(HttpRequestMessage request)
    {
        var key = Configuration.SupabaseServiceRoleKey;
        request.Headers.TryAddWithoutValidation("apikey", key);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
    }

    public static async Task UploadAsync(
        string objectPath,
        byte[] data,
        string contentType = "application/octet-stream",
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(data);

        using var request = new HttpRequestMessage(HttpMethod.Post, BuildObjectUrl(objectPath));
        AddAuthorization(request);
        request.Headers.TryAddWithoutValidation("x-upsert", "true");
        request.Content = new ByteArrayContent(data);
        request.Content.Headers.ContentType = new MediaTypeHeaderValue(contentType);

        using var response = await Client.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var details = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"Supabase Storage upload failed ({(int)response.StatusCode}): {details}");
        }
    }

    public static async Task<Stream?> DownloadAsync(
        string objectPath,
        CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, BuildObjectUrl(objectPath));
        AddAuthorization(request);

        using var response = await Client.SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound)
            return null;

        if (!response.IsSuccessStatusCode)
        {
            var details = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"Supabase Storage download failed ({(int)response.StatusCode}): {details}");
        }

        var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
        return new MemoryStream(bytes, writable: false);
    }

    public static async Task<bool> ExistsAsync(
        string objectPath,
        CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Head, BuildObjectUrl(objectPath));
        AddAuthorization(request);

        using var response = await Client.SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound)
            return false;

        if (!response.IsSuccessStatusCode)
        {
            var details = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"Supabase Storage check failed ({(int)response.StatusCode}): {details}");
        }

        return true;
    }

    public static async Task DeleteAsync(
        string objectPath,
        CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, BuildObjectUrl(objectPath));
        AddAuthorization(request);

        using var response = await Client.SendAsync(request, cancellationToken);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.NoContent)
            return;

        if (!response.IsSuccessStatusCode)
        {
            var details = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"Supabase Storage delete failed ({(int)response.StatusCode}): {details}");
        }
    }
}
