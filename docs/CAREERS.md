# Mergedialix recruitment

The public board is at `/careers`. Admins in the selected company can open Recruitment at `/dashboard/recruitment`. No vacancies are seeded. Closing an opening removes it from the board and keeps earlier applications available for review.

## Configure the API on Render

Use the environment settings of the API service. Keep credentials out of the web project and source control.

| Variable | Value |
| --- | --- |
| `CAREERS_COMPANY_ID` | The 24-character MongoDB `_id` of the Mergedialix record in `companies`. Verify the organization before enabling access. |
| `CAREERS_BUCKET` | Name of a dedicated private S3-compatible bucket with public access disabled |
| `CAREERS_REGION` | Bucket region for AWS or `auto` for Cloudflare R2 |
| `CAREERS_ENDPOINT` | Leave empty for AWS. For R2 use the HTTPS S3 API endpoint for the account, without the bucket name. |
| `CAREERS_ACCESS_KEY_ID` | Access key ID for the bucket |
| `CAREERS_SECRET_ACCESS_KEY` | Matching secret key |
| `RESEND_API_KEY` and `INVITATION_FROM` | Reuse the existing Resend credentials and verified sender address |

The API needs object read, write and delete access under `careers/`. Delete access allows cleanup when a submission fails. Files pass through the API on upload. Downloads use signed links valid for 60 seconds. Anyone with a link can use it during that time. Keep links private.

The public board stays empty without a valid company configuration. An admin can publish only after storage and email settings are present. Publishing does not test provider connectivity.

## Verify before advertising openings

1. In a staging environment, sign in as an admin of the selected company and publish a sample internship. Confirm that an unrelated workspace cannot access recruitment.
2. Apply with a test inbox and a harmless PDF up to 2 MB. Check the Resend confirmation and the matching application in Recruitment. An email failure leaves the saved application available.
3. Download the PDF, change the stage and refresh. Close the opening and confirm it disappears from the public board.
4. Before accepting real applications, establish who reviews files and when to remove old records and objects. Closing jobs does not purge personal data. File checks cover size and PDF markers only. Treat uploaded documents as untrusted.
