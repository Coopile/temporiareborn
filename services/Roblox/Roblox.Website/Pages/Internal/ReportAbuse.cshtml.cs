using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Roblox.Models.AbuseReport;
using Roblox.Services;
using ServiceProvider = Roblox.Services.ServiceProvider;

namespace Roblox.Website.Pages.Internal;

public class ReportAbuse : RobloxPageModel
{
    public string? failureMessage { get; set; }
    public string? successMessage { get; set; }

    [BindProperty]
    public AbuseReportReason reportReason { get; set; }

    [BindProperty]
    public string? reportMessage { get; set; }

    [BindProperty(SupportsGet = true)]
    public string? targetType { get; set; }

    [BindProperty(SupportsGet = true)]
    public string? targetId { get; set; }

    [BindProperty(SupportsGet = true)]
    public string? returnUrl { get; set; }

    private static readonly Regex AlphaRegex = new("[a-zA-Z]", RegexOptions.Compiled);

    public void OnGet()
    {
    }

    public async Task OnPost()
    {
        if (userSession == null)
        {
            failureMessage = "Not logged in.";
            return;
        }

        if (!Enum.IsDefined(reportReason) || reportReason == AbuseReportReason.None)
        {
            failureMessage = "Please select a report reason.";
            return;
        }

        if (string.IsNullOrWhiteSpace(reportMessage))
        {
            failureMessage = "Please provide at least 10 letters describing the report.";
            return;
        }

        // Count all letters in the message. The old code only counted the first
        // regex match and used the comparison backwards.
        var letterCount = AlphaRegex.Matches(reportMessage).Count;
        if (letterCount < 10)
        {
            failureMessage = "Your report message must contain at least 10 letters.";
            return;
        }

        var normalizedTargetType = (targetType ?? string.Empty).Trim().ToLowerInvariant();
        var normalizedTargetId = (targetId ?? string.Empty).Trim();
        if (!string.IsNullOrEmpty(normalizedTargetType) &&
            normalizedTargetType != "asset" && normalizedTargetType != "user")
        {
            failureMessage = "Invalid report target.";
            return;
        }

        if (!string.IsNullOrEmpty(normalizedTargetId) &&
            !Regex.IsMatch(normalizedTargetId, @"^\\d+$"))
        {
            failureMessage = "Invalid report target ID.";
            return;
        }

        var messageToSave = reportMessage.Trim();
        if (!string.IsNullOrEmpty(normalizedTargetType) && !string.IsNullOrEmpty(normalizedTargetId))
        {
            messageToSave = "Reported " + normalizedTargetType + " ID: " + normalizedTargetId +
                Environment.NewLine + Environment.NewLine + messageToSave;
        }

        using var ar = ServiceProvider.GetOrCreate<AbuseReportService>();
        await ar.InsertReport(userSession.userId, reportReason, messageToSave);
        successMessage = "Your report has been sent successfully.";

        reportReason = AbuseReportReason.None;
        reportMessage = null;
    }
}
