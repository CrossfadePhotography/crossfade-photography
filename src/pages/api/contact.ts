import type {
  APIRoute,
} from "astro";

export const prerender =
  false;

type ContactSubmission = {
  firstName: string;
  surname: string;
  email: string;
  category: string;
  details: string;
  company: string;
};

type FieldErrors =
  Partial<
    Record<
      keyof ContactSubmission,
      string
    >
  >;

const allowedCategories =
  new Set([
    "headshot",
    "event",
    "show",
    "other",
  ]);

const categoryLabels:
  Record<string, string> = {
    headshot: "Headshot",
    event: "Event",
    show: "Show / Performance",
    other: "Other",
  };

const emailPattern =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cleanText = (
  value: FormDataEntryValue
    | null,
  maximumLength: number
) =>
  String(
    value
    ?? ""
  )
    .trim()
    .slice(
      0,
      maximumLength
    );

const escapeHtml = (
  value: string
) =>
  value
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );

const sendEmail = async (
  apiKey: string,
  payload: Record<
    string,
    unknown
  >
) => {
  const response =
    await fetch(
      "https://api.resend.com/emails",
      {
        method: "POST",
        headers: {
          Authorization:
            `Bearer ${apiKey}`,
          "Content-Type":
            "application/json",
        },
        body:
          JSON.stringify(
            payload
          ),
      }
    );

  if (!response.ok) {
    const responseText =
      await response.text();

    throw new Error(
      `Resend returned ${response.status}: ${responseText}`
    );
  }

  return response.json();
};

export const POST:
  APIRoute =
  async ({
    request,
  }) => {
    let formData:
      FormData;

    try {
      formData =
        await request.formData();
    } catch {
      return new Response(
        JSON.stringify({
          message:
            "The submitted form could not be read.",
        }),
        {
          status: 400,
          headers: {
            "Content-Type":
              "application/json",
          },
        }
      );
    }

    const submission:
      ContactSubmission = {
        firstName:
          cleanText(
            formData.get(
              "firstName"
            ),
            80
          ),
        surname:
          cleanText(
            formData.get(
              "surname"
            ),
            80
          ),
        email:
          cleanText(
            formData.get(
              "email"
            ),
            254
          ),
        category:
          cleanText(
            formData.get(
              "category"
            ),
            40
          ),
        details:
          cleanText(
            formData.get(
              "details"
            ),
            5000
          ),
        company:
          cleanText(
            formData.get(
              "company"
            ),
            120
          ),
      };

    /*
     * A filled honeypot is treated as a successful submission
     * so automated bots do not learn how the form is filtered.
     */
    if (submission.company) {
      return new Response(
        JSON.stringify({
          ok: true,
        }),
        {
          status: 200,
          headers: {
            "Content-Type":
              "application/json",
          },
        }
      );
    }

    const errors:
      FieldErrors = {};

    if (!submission.firstName) {
      errors.firstName =
        "Please enter your first name.";
    }

    if (!submission.surname) {
      errors.surname =
        "Please enter your surname.";
    }

    if (!submission.email) {
      errors.email =
        "Please enter your email address.";
    } else if (
      !emailPattern.test(
        submission.email
      )
    ) {
      errors.email =
        "Please enter a valid email address.";
    }

    if (
      !allowedCategories.has(
        submission.category
      )
    ) {
      errors.category =
        "Please select a photography category.";
    }

    if (
      Object.keys(
        errors
      ).length > 0
    ) {
      return new Response(
        JSON.stringify({
          message:
            "Please complete the highlighted fields.",
          errors,
        }),
        {
          status: 422,
          headers: {
            "Content-Type":
              "application/json",
          },
        }
      );
    }

    const apiKey =
      import.meta.env
        .RESEND_API_KEY;

    const toEmail =
      import.meta.env
        .CONTACT_TO_EMAIL;

    const fromEmail =
      import.meta.env
        .CONTACT_FROM_EMAIL;

    if (
      !apiKey
      || !toEmail
      || !fromEmail
    ) {
      console.error(
        "Contact email environment variables are missing."
      );

      return new Response(
        JSON.stringify({
          message:
            "Email delivery has not been configured yet.",
        }),
        {
          status: 503,
          headers: {
            "Content-Type":
              "application/json",
          },
        }
      );
    }

    const fullName =
      `${submission.firstName} ${submission.surname}`;

    const categoryLabel =
      categoryLabels[
        submission.category
      ]
      ?? "Other";

    const safeName =
      escapeHtml(
        fullName
      );

    const safeEmail =
      escapeHtml(
        submission.email
      );

    const safeCategory =
      escapeHtml(
        categoryLabel
      );

    const safeDetails =
      escapeHtml(
        submission.details
        || "No further details were supplied."
      ).replaceAll(
        "\n",
        "<br />"
      );

    const notificationSubject =
      `New ${categoryLabel} enquiry from ${fullName}`;

    const notificationHtml =
      `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#141414">
          <h1 style="font-family:Georgia,serif;font-weight:400">
            New photography enquiry
          </h1>
          <p><strong>Name:</strong> ${safeName}</p>
          <p><strong>Email:</strong> ${safeEmail}</p>
          <p><strong>Category:</strong> ${safeCategory}</p>
          <p><strong>Further details:</strong></p>
          <p>${safeDetails}</p>
        </div>
      `;

    const notificationText =
      [
        "New photography enquiry",
        "",
        `Name: ${fullName}`,
        `Email: ${submission.email}`,
        `Category: ${categoryLabel}`,
        "",
        "Further details:",
        submission.details
          || "No further details were supplied.",
      ].join(
        "\n"
      );

    const confirmationSubject =
      "Your Crossfade Photography enquiry";

    const confirmationHtml =
      `
        <div style="font-family:Arial,sans-serif;line-height:1.7;color:#141414">
          <h1 style="font-family:Georgia,serif;font-weight:400">
            Thank you, ${escapeHtml(submission.firstName)}.
          </h1>
          <p>
            Your ${safeCategory.toLowerCase()} enquiry has been received.
          </p>
          <p>
            I’ll review the details and get back to you with availability
            and the next steps.
          </p>
          <p>
            Crossfade Photography
          </p>
        </div>
      `;

    const confirmationText =
      [
        `Thank you, ${submission.firstName}.`,
        "",
        `Your ${categoryLabel.toLowerCase()} enquiry has been received.`,
        "",
        "I’ll review the details and get back to you with availability and the next steps.",
        "",
        "Crossfade Photography",
      ].join(
        "\n"
      );

    try {
      await sendEmail(
        apiKey,
        {
          from:
            fromEmail,
          to: [
            toEmail,
          ],
          reply_to:
            submission.email,
          subject:
            notificationSubject,
          html:
            notificationHtml,
          text:
            notificationText,
        }
      );

      await sendEmail(
        apiKey,
        {
          from:
            fromEmail,
          to: [
            submission.email,
          ],
          reply_to:
            toEmail,
          subject:
            confirmationSubject,
          html:
            confirmationHtml,
          text:
            confirmationText,
        }
      );

      return new Response(
        JSON.stringify({
          ok: true,
        }),
        {
          status: 200,
          headers: {
            "Content-Type":
              "application/json",
          },
        }
      );
    } catch (
      error
    ) {
      console.error(
        "Contact form email failed:",
        error
      );

      return new Response(
        JSON.stringify({
          message:
            "Your enquiry could not be sent right now. Please try again shortly.",
        }),
        {
          status: 502,
          headers: {
            "Content-Type":
              "application/json",
          },
        }
      );
    }
  };