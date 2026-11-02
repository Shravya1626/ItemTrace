


import { useEffect, useState } from "react";

import "./App.css";



const API = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

function imageSrc(imageUrl) {
  if (!imageUrl) return "";
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  return `${API}${imageUrl.startsWith("/") ? "" : "/"}${imageUrl}`;
}

const emptyAuthForm = { name: "", email: "", password: "" };



const emptyItemForm = {

  title: "",

  description: "",

  category: "",

  location: "",

  item_date: new Date().toISOString().slice(0, 16),

};



const emptyClaimForm = {
  evidence_description: "",
};



function token() {

  return sessionStorage.getItem("itemtrace_token");

}



async function apiRequest(path, options = {}) {

  const response = await fetch(`${API}${path}`, {

    ...options,

    headers: {

      Accept: "application/json",

      ...(options.body ? { "Content-Type": "application/json" } : {}),

      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),

      ...options.headers,

    },

  });



  const data = await response.json().catch(() => ({}));



  if (response.status === 401) {

    sessionStorage.removeItem("itemtrace_token");

    sessionStorage.removeItem("itemtrace_user");

    throw new Error("Your session expired. Please log in again.");

  }



  if (!response.ok) {

    const detail = Array.isArray(data.detail)

      ? data.detail.map((e) => e.msg).join(", ")

      : data.detail;



    throw new Error(

      typeof detail === "string" ? detail : "The request could not be completed."

    );

  }



  return data;

}



function App() {

  const [backendStatus, setBackendStatus] = useState("Checking...");

  const [page, setPage] = useState("home");

  const [form, setForm] = useState(emptyAuthForm);

  const [message, setMessage] = useState("");

  const [busy, setBusy] = useState(false);

  const [reportType, setReportType] = useState("lost");

  const [itemForm, setItemForm] = useState(emptyItemForm);
  const [itemPhoto, setItemPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");


  const [items, setItems] = useState([]);

  const [itemsLoading, setItemsLoading] = useState(false);



  const [matches, setMatches] = useState([]);

  const [matchesLoading, setMatchesLoading] = useState(false);

  const [selectedMatchIds, setSelectedMatchIds] = useState(null);



  const [notifications, setNotifications] = useState([]);

  const [notificationsLoading, setNotificationsLoading] = useState(false);

  const [notificationsError, setNotificationsError] = useState("");

  const [unreadCount, setUnreadCount] = useState(0);

  const [notificationFilter, setNotificationFilter] = useState("all");



  const [verificationRequests, setVerificationRequests] = useState([]);

  const [verificationLoading, setVerificationLoading] = useState(false);

  const [claimForm, setClaimForm] = useState(emptyClaimForm);

  const [claimMatch, setClaimMatch] = useState(null);

  const [ownerAnswers, setOwnerAnswers] = useState({});
  const [ownerQuestions, setOwnerQuestions] = useState({});
  const [ownerDecisions, setOwnerDecisions] = useState({});



  const [user, setUser] = useState(() => {

    try {

      return JSON.parse(sessionStorage.getItem("itemtrace_user") || "null");

    } catch {

      return null;

    }

  });



  useEffect(() => {

    fetch(`${API}/health`)

      .then((r) => {

        if (!r.ok) throw new Error();

        return r.json();

      })

      .then((d) =>

        setBackendStatus(d.status === "healthy" ? "Connected" : "Unavailable")

      )

      .catch(() => setBackendStatus("Not connected"));

  }, []);



  function go(next) {

    setPage(next);

    setMessage("");

    window.scrollTo({ top: 0, behavior: "smooth" });

  }



  function openPage(next) {

    if (user && (next === "login" || next === "register")) {

      go("dashboard");

      setMessage("You are already logged in.");

      return;

    }



    setForm(emptyAuthForm);

    go(next);

  }



  function handleApiError(error) {

    const text = error?.message || "Unable to connect to the backend.";



    if (text.toLowerCase().includes("session expired")) {

      setUser(null);

      setPage("login");

    }



    setMessage(text);

  }



  async function submitAuth(event) {

    event.preventDefault();

    setBusy(true);

    setMessage("");



    try {

      const registering = page === "register";

      const data = await apiRequest(registering ? "/register" : "/login", {

        method: "POST",

        body: JSON.stringify(

          registering

            ? {

                name: form.name.trim(),

                email: form.email.trim(),

                password: form.password,

              }

            : {

                email: form.email.trim(),

                password: form.password,

              }

        ),

      });



      if (registering) {

        setPage("login");

        setForm({ ...emptyAuthForm, email: form.email.trim() });

        setMessage("Account created! Please log in.");

      } else {

        sessionStorage.setItem("itemtrace_token", data.access_token);

        sessionStorage.setItem("itemtrace_user", JSON.stringify(data.user));

        setUser(data.user);

        setForm(emptyAuthForm);

        go("dashboard");

      }

    } catch (error) {

      handleApiError(error);

    } finally {

      setBusy(false);

    }

  }



  function logout() {

    sessionStorage.removeItem("itemtrace_token");

    sessionStorage.removeItem("itemtrace_user");

    setUser(null);

    setForm(emptyAuthForm);

    setItems([]);

    setMatches([]);

    setNotifications([]);

    setVerificationRequests([]);

    setSelectedMatchIds(null);

    setClaimMatch(null);

    go("home");

  }



  function requireLogin(text) {

    if (user) {

      go("workspace");

    } else {

      go("login");

      setMessage(text);

    }

  }



  function openReport(type) {
  setReportType(type);
  setItemForm({
    ...emptyItemForm,
    item_date: new Date().toISOString().slice(0, 16),
  });
  setItemPhoto(null);
  setPhotoPreview("");
  go("item-form");
}



 async function submitItemReport(event) {
  event.preventDefault();

  // A photo is mandatory when reporting a found item.
  if (reportType === "found" && !itemPhoto) {
    setMessage("Please upload a photo of the found item before submitting.");
    return;
  }

  setBusy(true);
  setMessage("");

  try {
    const itemDate = new Date(itemForm.item_date).toISOString();

    let data;

    if (itemPhoto) {
      // Send the report and photo as multipart/form-data.
      const formData = new FormData();

      formData.append("title", itemForm.title.trim());
      formData.append("description", itemForm.description.trim());
      formData.append("category", itemForm.category.trim());
      formData.append("location", itemForm.location.trim());
      formData.append("item_date", itemDate);
      formData.append("report_type", reportType);
      formData.append("photo", itemPhoto);

      const response = await fetch(`${API}/items/with-photo`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          ...(token()
            ? { Authorization: `Bearer ${token()}` }
            : {}),
        },
        body: formData,
      });

      data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        sessionStorage.removeItem("itemtrace_token");
        sessionStorage.removeItem("itemtrace_user");
        setUser(null);
        setPage("login");
        throw new Error("Your session expired. Please log in again.");
      }

      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map((e) => e.msg).join(", ")
          : data.detail;

        throw new Error(
          typeof detail === "string"
            ? detail
            : "The photo report could not be submitted."
        );
      }
    } else {
      // Preserve the original JSON endpoint when no photo is selected.
      data = await apiRequest("/items", {
        method: "POST",
        body: JSON.stringify({
          title: itemForm.title.trim(),
          description: itemForm.description.trim(),
          category: itemForm.category.trim(),
          location: itemForm.location.trim(),
          item_date: itemDate,
          report_type: reportType,
        }),
      });
    }

    setItemForm(emptyItemForm);
    setItemPhoto(null);
    setPhotoPreview("");

    setMessage(
      `${reportType === "lost" ? "Lost" : "Found"} item report created successfully! Report ID: ${data.item?.id ?? "created"}.`
    );

    go("report-success");
  } catch (error) {
    handleApiError(error);
  } finally {
    setBusy(false);
  }
}



  async function loadMyItems() {

    go("my-items");

    setItemsLoading(true);

    setItems([]);

    setMessage("");



    try {

      const data = await apiRequest("/my-items");

      const list = Array.isArray(data)

        ? data

        : Array.isArray(data.items)

          ? data.items

          : [];

      setItems(list);



      if (!list.length) setMessage("You haven't submitted any reports yet.");

    } catch (error) {

      handleApiError(error);

    } finally {

      setItemsLoading(false);

    }

  }



  async function loadMatches() {

    go("matches");

    setMatchesLoading(true);

    setMatches([]);

    setMessage("");



    try {

      const data = await apiRequest("/matches");

      const list = Array.isArray(data.matches) ? data.matches : [];

      setMatches(list);



      if (!list.length) {

        setMessage(

          "No potential matches found yet. Submit both lost and found reports, then refresh."

        );

      }

    } catch (error) {

      handleApiError(error);

    } finally {

      setMatchesLoading(false);

    }

  }



  async function loadNotifications() {

    go("notifications");

    setNotificationsLoading(true);

    setNotificationsError("");



    try {

      const data = await apiRequest("/notifications");

      const list = Array.isArray(data.notifications) ? data.notifications : [];



      setNotifications(list);

      setUnreadCount(

        typeof data.unread_count === "number"

          ? data.unread_count

          : list.filter((n) => !n.is_read).length

      );

    } catch (error) {

      setNotificationsError(error.message || "Unable to load notifications.");

    } finally {

      setNotificationsLoading(false);

    }

  }



  async function markNotificationRead(id) {

    try {

      await apiRequest(`/notifications/${id}/read`, { method: "PATCH" });



      setNotifications((current) =>

        current.map((n) => (n.id === id ? { ...n, is_read: true } : n))

      );

      setUnreadCount((count) => Math.max(0, count - 1));

    } catch (error) {

      setNotificationsError(error.message || "Unable to update notification.");

    }

  }



  async function openNotificationMatch(notification) {
    const type = notification.notification_type || "";

    // Finder-facing verification notifications open the found-item owner's claims.
    if (type.startsWith("verification:") || type.startsWith("verification-result:")) {
      await loadOwnerVerifications();
      return;
    }

    // Claimant-facing updates open the claimant's own claims.
    if (
      type.startsWith("verification-response:") ||
      type.startsWith("verification-decision:") ||
      type.startsWith("verification-question:")
    ) {
      await loadMyVerifications();
      return;
    }

    const matchInfo = type.match(/^match:(\d+):(\d+)$/);
    if (matchInfo) {
      setSelectedMatchIds({
        lostId: Number(matchInfo[1]),
        foundId: Number(matchInfo[2]),
      });
      await loadMatches();
      return;
    }

    setMessage("This notification does not contain a direct page link.");
  }



  function openClaim(match) {

    const lost = match.lost_item || match.lost || match.lost_report || {};

    const found = match.found_item || match.found || match.found_report || {};



    if (!lost.id || !found.id) {

      setMessage("The lost and found report IDs are missing from this match.");

      return;

    }



    setClaimMatch({

      lostId: Number(lost.id),

      foundId: Number(found.id),

      lostTitle: lost.title || "Lost item",

      foundTitle: found.title || "Found item",

    });

    setClaimForm(emptyClaimForm);

    go("claim-form");

  }



  async function submitClaim(event) {
    event.preventDefault();
    if (!claimMatch) {
      setMessage("Select a potential match first.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const data = await apiRequest("/verifications", {
        method: "POST",
        body: JSON.stringify({
          lost_item_id: claimMatch.lostId,
          found_item_id: claimMatch.foundId,
          evidence_description: claimForm.evidence_description.trim() || null,
        }),
      });
      setClaimForm(emptyClaimForm);
      setMessage(`${data.message || "Verification request submitted."} Request ID: ${data.verification_id}.`);
      await loadMyVerifications();
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }

  async function loadMyVerifications() {

    go("my-verifications");

    setVerificationLoading(true);

    setVerificationRequests([]);

    setMessage("");



    try {

      const data = await apiRequest("/verifications/mine");


      setVerificationRequests(Array.isArray(data) ? data : data.requests || []);

    } catch (error) {

      handleApiError(error);

    } finally {

      setVerificationLoading(false);

    }

  }



  async function loadOwnerVerifications() {

    go("owner-verifications");

    setVerificationLoading(true);

    setVerificationRequests([]);

    setMessage("");



    try {

      const data = await apiRequest("/verifications/owner");

      setVerificationRequests(Array.isArray(data) ? data : data.requests || []);

    } catch (error) {

      handleApiError(error);

    } finally {

      setVerificationLoading(false);

    }

  }



  async function submitOwnerQuestion(id) {
  const form = ownerQuestions[id] || {};
  const question = (form.question || "").trim();
  const expectedAnswer = (form.expected_answer || "").trim();


  if (!question || !expectedAnswer) {
    setMessage("Enter the verification question and expected answer.");
    return;
  }


  if (question.length < 5) {
    setMessage("The question must contain at least 5 characters.");
    return;
  }

  setBusy(true);
  setMessage("");

  try {
    const data = await apiRequest(`/verifications/${id}/owner-question`, {
      method: "POST",
      body: JSON.stringify({
  verification_question: question,
  expected_answer: expectedAnswer,
}),
    });

    setOwnerQuestions((current) => ({
  ...current,
  [id]: { question: "", expected_answer: "" },
}));

    await loadOwnerVerifications();
    setMessage(data.message || "Private question sent successfully.");
  } catch (error) {
    handleApiError(error);
  } finally {
    setBusy(false);
  }
}

  async function submitClaimantAnswer(id) {
    const answer = (ownerAnswers[id] || "").trim();

    if (!answer) {
      setMessage("Please enter your answer.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const data = await apiRequest(
        `/verifications/${id}/claimant-answer`,
        {
          method: "POST",
          body: JSON.stringify({
            claimant_answer: answer,
          }),
        }
      );

      setOwnerAnswers((current) => ({
        ...current,
        [id]: "",
      }));

      setMessage(data.message || "Answer submitted successfully.");

      await loadMyVerifications();
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusy(false);
    }
  }


  async function submitOwnerDecision(id, decision) {
  const details = ownerDecisions[id] || {};

  const collectionPlace = (details.collection_place || "").trim();
  const collectionDate = details.collection_date || "";
  const collectionTime = details.collection_time || "";
  if (decision === "inconclusive") {
  const request = verificationRequests.find(
    (item) => Number(item.id) === Number(id)
  );

  if (!request || Number(request.question_round || 0) < 3) {
    setMessage(
      "Inconclusive decision is allowed only after three questions."
    );
    return;
  }
}

  if (decision === "approved") {
    if (!collectionPlace || !collectionDate || !collectionTime) {
      setMessage("Enter the collection place, date, and time before accepting the claim.");
      return;
    }

    if (collectionPlace.length < 3) {
      setMessage("Enter a valid collection place.");
      return;
    }
  }

  setBusy(true);
  setMessage("");

  try {
    const data = await apiRequest(
      `/verifications/${id}/owner-decision`,
      {
        method: "POST",
        body: JSON.stringify({
          decision,
          collection_place:
            decision === "approved" ? collectionPlace : null,
          collection_date:
            decision === "approved" ? collectionDate : null,
          collection_time:
            decision === "approved" ? collectionTime : null,
        }),
      }
    );

    await loadOwnerVerifications();
    setMessage(data.message || "Claim decision saved.");

    setOwnerDecisions((current) => ({
      ...current,
      [id]: {
        collection_place: "",
        collection_date: "",
        collection_time: "",
      },
    }));
  } catch (error) {
    handleApiError(error);
  } finally {
    setBusy(false);
  }
}

  function statusLabel(status) {

    return (status || "pending")

      .replaceAll("_", " ")

      .replace(/\b\w/g, (c) => c.toUpperCase());

  }



  function renderVerificationCard(request, mode) {
    const round = Number(request.question_round || 0);
      const nextQuestionNumber = round + 1;

const canOwnerSetQuestion =
  mode === "owner" &&
  ["pending", "claimant_answered", "needs_more_evidence"].includes(
    request.status
  ) &&
  round < 3;

const canClaimantAnswer =
  mode === "claimant" && request.status === "question_set";

const canOwnerDecide =
  mode === "owner" && request.status === "claimant_answered";

const isInconclusive = request.status === "inconclusive";



    return (

      <article className="feature-card" key={request.id}>

        <p className="feature-number">VERIFICATION REQUEST #{request.id}</p>

        <h2>{statusLabel(request.status)}</h2>

{["approved", "rejected"].includes(request.status) && (
  <div
    className={`claim-decision ${
      request.status === "approved" ? "claim-approved" : "claim-rejected"
    }`}
  >
    <strong>
      {request.status === "approved" ? "Claim Approved" : "Claim Rejected"}
    </strong>

    <p>
      {request.status === "approved"
        ? mode === "claimant"
          ? "Your ownership claim was approved."
          : "You approved this ownership claim."
        : mode === "claimant"
          ? "Your ownership claim was rejected."
          : "You rejected this ownership claim."}
    </p>
  </div>
)}
{isInconclusive && (
  <div className="claim-decision claim-decision-rejected">
    <strong>Ownership Could Not Be Verified</strong>
    <p>
      The finder could not confidently verify ownership after
      three questions. This claim is now closed.
    </p>
  </div>
)}

        {mode === "claimant" && request.status === "rejected" && (
          <div className="claim-decision claim-decision-rejected">
            <strong>Claim not approved</strong>
            <p>
              {request.decision_message ||
                "The verification answer did not match. You can review your details before submitting a new claim if the system allows it."}
            </p>
          </div>
        )}

        {mode === "claimant" &&
          !["approved", "rejected", "inconclusive"].includes(request.status) && (
            <div className="claim-decision">
              <strong>Current status: {statusLabel(request.status)}</strong>
              <p>
                Check back here for updates or any action needed from you.
              </p>
            </div>
          )}

        <div className="claim-reference-details">
          <p>
            <strong>Lost report ID:</strong> {request.lost_item_id}
          </p>
          <p>
            <strong>Found report ID:</strong> {request.found_item_id}
          </p>
        </div>
        {/* Collection details visible to the claimant after approval */}
{mode === "claimant" &&
  request.status === "approved" && (
    <div className="claim-decision claim-approved">
      <h3>Collection Details</h3>

      <p>
        <strong>Collection Location:</strong>{" "}
        {request.collection_place || "Not provided"}
      </p>

      <p>
        <strong>Collection Date:</strong>{" "}
        {request.collection_date || "Not provided"}
      </p>

      <p>
        <strong>Collection Time:</strong>{" "}
        {request.collection_time || "Not provided"}
      </p>

      <p>
        Please collect your item at the scheduled place and time.
      </p>
    </div>
  )}

        {request.verification_question && (
          <div className="claim-question">
            <p className="claim-section-label">
              PRIVATE QUESTION ASKED BY THE FINDER
            </p>
            <p>{request.verification_question}</p>
          </div>
        )}
                {mode === "owner" &&
          (request.claimant_answer || request.expected_answer) && (
            <div className="match-item">
              <p className="feature-number">ANSWER REVIEW — PRIVATE</p>

              <p>
                <strong>Expected answer:</strong>{" "}
                {request.expected_answer || "Unavailable for this request"}
              </p>

              <p>
                <strong>Claimant's actual answer:</strong>{" "}
                {request.claimant_answer ||
                  "The claimant has not answered yet."}
              </p>

              {typeof request.answer_matches === "boolean" && (
                <p>
                  <strong>Answer result:</strong>{" "}
                  {request.answer_matches ? "Matched" : "Did not match"}
                </p>
              )}
            </div>
          )}
          {mode === "owner" &&
  Array.isArray(request.question_history) &&
  request.question_history.length > 0 && (
    <div className="match-item">
      <p className="feature-number">
        COMPLETE VERIFICATION HISTORY — PRIVATE
      </p>

      {request.question_history.map((entry) => (
        <div key={entry.round}>
          <p>
            <strong>Question {entry.round}:</strong>{" "}
            {entry.question}
          </p>

          <p>
            <strong>Expected answer:</strong>{" "}
            {entry.expected_answer || "Unavailable"}
          </p>

          <p>
            <strong>Claimant's answer:</strong>{" "}
            {entry.claimant_answer || "Not available"}
          </p>

          <p>
            <strong>Result:</strong>{" "}
            {entry.answer_matches === true
              ? "Matched"
              : entry.answer_matches === false
                ? "Did not match"
                : "Not evaluated"}
          </p>

          <hr />
        </div>
      ))}
    </div>
  )}

        {request.created_at && (
          <p className="claim-submitted-date">
            <strong>Submitted:</strong>{" "}
            {new Date(request.created_at).toLocaleString()}
          </p>
        )}




        {canOwnerSetQuestion && (
  <form
    onSubmit={(event) => {
      event.preventDefault();
      submitOwnerQuestion(request.id)
    }}
  >
    <label>
      Private question for the claimant (Question {nextQuestionNumber} of 3)

      <textarea
        value={ownerQuestions[request.id]?.question || ""}
        onChange={(event) =>
          setOwnerQuestions((current) => ({
            ...current,
            [request.id]: {
              ...current[request.id],
              question: event.target.value,
            },
          }))
        }
        placeholder="Example: What unique mark is on the item?"
        minLength={5}
        maxLength={500}
        rows={3}
        required
      />
    </label>

    <label>
      Expected answer (kept private)

      <input
        type="password"
        autoComplete="off"
        value={ownerQuestions[request.id]?.expected_answer || ""}
        onChange={(event) =>
          setOwnerQuestions((current) => ({
            ...current,
            [request.id]: {
              ...current[request.id],
              expected_answer: event.target.value,
            },
          }))
        }
        placeholder="Expected answer"
        maxLength={1000}
        required
      />
    </label>

    <p className="match-warning">
      The claimant's answer is checked privately. If it matches, you will
      receive a notification and can accept or reject the claim yourself.
    </p>

    <button
      type="submit"
      className="primary-button full-width"
      disabled={busy}
    >
      {busy ? "Saving..." : "Send private question"}
    </button>
  </form>
)}

        {canClaimantAnswer && (
          <form onSubmit={(event) => { event.preventDefault(); submitClaimantAnswer(request.id); }}>
            <label>
              Your answer to the owner's question
              <input
                type="password" autoComplete="off"
                value={ownerAnswers[request.id] || ""}
                onChange={(event) => setOwnerAnswers((current) => ({ ...current, [request.id]: event.target.value }))}
                placeholder="Enter your answer privately" maxLength={1000} required
              />
            </label>

            <p className="match-warning">Your answer is checked privately. If correct, the finder will make the final decision.</p>
            <button className="primary-button full-width" disabled={busy}>
              {busy ? "Submitting..." : "Submit private answer"}
            </button>
          </form>
        )}

        {canOwnerDecide && (
  <div className="match-item">
    <p>
      <strong>Review the claimant's answer.</strong>
      {" "}You can now approve or reject this ownership claim.
    </p>

    <label>
      Collection place
      <input
        type="text"
        value={ownerDecisions[request.id]?.collection_place || ""}
        onChange={(event) =>
          setOwnerDecisions((current) => ({
            ...current,
            [request.id]: {
              ...current[request.id],
              collection_place: event.target.value,
            },
          }))
        }
        placeholder="Example: Main entrance of the building"
        maxLength={500}
      />
    </label>

    <label>
      Collection date
      <input
        type="date"
        value={ownerDecisions[request.id]?.collection_date || ""}
        min={new Date().toISOString().slice(0, 10)}
        onChange={(event) =>
          setOwnerDecisions((current) => ({
            ...current,
            [request.id]: {
              ...current[request.id],
              collection_date: event.target.value,
            },
          }))
        }
      />
    </label>

    <label>
      Collection time
      <input
        type="time"
        value={ownerDecisions[request.id]?.collection_time || ""}
        onChange={(event) =>
          setOwnerDecisions((current) => ({
            ...current,
            [request.id]: {
              ...current[request.id],
              collection_time: event.target.value,
            },
          }))
        }
      />
    </label>

    <p className="match-warning">
      Collection details will be shared with the claimant only after approval.
    </p>

    <div className="notification-page-actions">
      <button
        type="button"
        className="primary-button"
        disabled={busy}
        onClick={() => submitOwnerDecision(request.id, "approved")}
      >
        Accept claim and notify claimant
      </button>

      <button
        type="button"
        className="secondary-button"
        disabled={busy}
        onClick={() => submitOwnerDecision(request.id, "rejected")}
      >
        Reject claim
      </button>
      {round === 3 && (
  <button
    type="button"
    className="secondary-button"
    disabled={busy}
    onClick={() => submitOwnerDecision(request.id, "inconclusive")}
  >
    Mark Inconclusive
  </button>
)}
    </div>
  </div>
)}

      </article>

    );

  }



  return (

    <div className="app">

      <header className="navbar">

        <a

          className="logo"

          href="#home"

          onClick={(event) => {

            event.preventDefault();

            go(user ? "dashboard" : "home");

          }}

        >

          ItemTrace<span>.</span>

        </a>



        <nav>

          <a

            href="#how-it-works"

            onClick={(event) => {

              event.preventDefault();

              if (user) go("workspace");

              else {

                go("home");

                setTimeout(

                  () =>

                    document

                      .getElementById("how-it-works")

                      ?.scrollIntoView({ behavior: "smooth" }),

                  0

                );

              }

            }}

          >

            How it works

          </a>



          <a

            href="#report"

            onClick={(event) => {

              event.preventDefault();

              user ? openReport("lost") : requireLogin("Log in to report an item.");

            }}

          >

            Report an item

          </a>



          <a

            href="#discover"

            onClick={(event) => {

              event.preventDefault();

              requireLogin("Log in to explore items.");

            }}

          >

            Discover

          </a>

        </nav>



        {user && (

          <button className="notification-nav-button" onClick={loadNotifications}>

            Notifications

            {unreadCount > 0 && (

              <span className="notification-badge">

                {unreadCount > 99 ? "99+" : unreadCount}

              </span>

            )}

          </button>

        )}



        {user ? (

          <button className="login-link" onClick={logout}>

            Log out

          </button>

        ) : (

          <button className="login-link" onClick={() => openPage("login")}>

            Log in

          </button>

        )}

      </header>



      {page === "home" && (

        <main id="home">

          <section className="hero">

            <p className="eyebrow">LOST SOMETHING? LET'S FIND IT.</p>

            <h1>

              Lost it. Found it.

              <br />

              <span>Trace it.</span>

            </h1>

            <p className="hero-text">

              A smarter way to reconnect lost belongings with the people who

              matter most.

            </p>

            <div className="hero-actions">

              <button

                className="primary-button"

                onClick={() => requireLogin("Log in to report an item.")}

              >

                Report an item ?

              </button>

              <button

                className="secondary-button"

                onClick={() => requireLogin("Log in to explore items.")}

              >

                Explore found items

              </button>

            </div>

            <p className="status">

              <span

                className={

                  backendStatus === "Connected"

                    ? "status-dot online"

                    : "status-dot"

                }

              />

              Backend: <strong>{backendStatus}</strong>

            </p>

          </section>



          <section className="features" id="how-it-works">

            <article className="feature-card" id="report">

              <span className="feature-number">01 / REPORT</span>

              <h2>Tell us what you lost.</h2>

              <p>Add an item's description, category, location, date and photo to create a report.</p>

            </article>

            <article className="feature-card" id="discover">

              <span className="feature-number">02 / DISCOVER</span>

              <h2>Find possible matches.</h2>

              <p>ItemTrace compares reported details to suggest potential matches.</p>

            </article>

            <article className="feature-card" id="verify">

              <span className="feature-number">03 / VERIFY</span>

              <h2>Verify before returning.</h2>

              <p>Private ownership evidence and review help reduce incorrect claims.</p>

            </article>

          </section>



          <footer>

            <p>Every match is a suggestion, not proof of ownership.</p>

            <p>© ItemTrace</p>

          </footer>

        </main>

      )}



      {(page === "login" || page === "register") && (

        <main className="auth-page">

          <section className="auth-card">

            <p className="eyebrow">YOUR ITEMTRACE ACCOUNT</p>

            <h1>{page === "register" ? "Create your account." : "Welcome back."}</h1>

            <p className="hero-text">

              {page === "register"

                ? "Join ItemTrace to report and recover belongings."

                : "Log in to continue your lost-and-found journey."}

            </p>



            <form onSubmit={submitAuth}>

              {page === "register" && (

                <label>

                  Full name

                  <input

                    value={form.name}

                    onChange={(e) => setForm({ ...form, name: e.target.value })}

                    placeholder="Enter your full name"

                    required

                  />

                </label>

              )}

              <label>

                Email address

                <input

                  type="email"

                  value={form.email}

                  onChange={(e) => setForm({ ...form, email: e.target.value })}

                  placeholder="you@example.com"

                  required

                />

              </label>

              <label>

                Password

                <input

                  type="password"

                  value={form.password}

                  onChange={(e) => setForm({ ...form, password: e.target.value })}

                  placeholder="Enter your password"

                  required

                />

              </label>

              {message && <p className="message">{message}</p>}

              <button className="primary-button full-width" disabled={busy}>

                {busy ? "Please wait..." : page === "register" ? "Create account" : "Log in"}

              </button>

            </form>



            <p className="auth-switch">

              {page === "register" ? "Already have an account?" : "Don't have an account?"}{" "}

              <button

                className="text-button"

                onClick={() => openPage(page === "register" ? "login" : "register")}

              >

                {page === "register" ? "Log in" : "Sign up"}

              </button>

            </p>

          </section>

        </main>

      )}



      {(page === "dashboard" || page === "workspace") && user && (

        <main className="workspace-page">

          <section className="workspace-header">

            <p className="eyebrow">{page === "dashboard" ? "YOUR ITEMTRACE SPACE" : "YOUR WORKSPACE"}</p>

            <h1>

              {page === "dashboard"

                ? `Hey, ${user.name || user.full_name || "there"}!`

                : "What are we tracing today?"}

            </h1>

            <p>{page === "dashboard" ? "What would you like to do today?" : "Choose an action to continue."}</p>

          </section>



          {message && <p className="message">{message}</p>}



          <section className="workspace-grid">

            <button className="workspace-card" onClick={() => openReport("lost")}>

              <span className="feature-number">01</span>

              <h2>Report a lost item</h2>

              <p>Tell us about something you've lost.</p>

              <span>Get started ?</span>

            </button>

            <button className="workspace-card" onClick={() => openReport("found")}>

              <span className="feature-number">02</span>

              <h2>Report a found item</h2>

              <p>Help someone reconnect with their belongings.</p>

              <span>Get started ?</span>

            </button>

            <button className="workspace-card" onClick={loadMyItems}>

              <span className="feature-number">03</span>

              <h2>My reports</h2>

              <p>View the items you've reported.</p>

              <span>View reports ?</span>

            </button>

            <button className="workspace-card" onClick={loadMatches}>

              <span className="feature-number">04</span>

              <h2>Discover matches</h2>

              <p>Explore possible lost-and-found matches.</p>

              <span>Find matches ?</span>

            </button>

            <button className="workspace-card" onClick={loadMyVerifications}>

              <span className="feature-number">05</span>

              <h2>My Claims</h2>

              <p>Track ownership claims you've submitted.</p>

              <span>View claims ?</span>

            </button>

            <button className="workspace-card" onClick={loadOwnerVerifications}>
              <span className="feature-number">06</span>
              <h2>Claim Requests</h2>
              <p>
                Review and verify claims for items you've found.
              </p>
              <span>Review requests ?</span>
            </button>

          </section>

        </main>

      )}



      {page === "item-form" && user && (

        <main className="auth-page">

          <section className="auth-card">

            <p className="eyebrow">{reportType === "lost" ? "LOST ITEM" : "FOUND ITEM"}</p>

            <h1>{reportType === "lost" ? "What did you lose?" : "What did you find?"}</h1>

            <p className="hero-text">Provide accurate details to help ItemTrace find potential matches.</p>



            <form onSubmit={submitItemReport}>

              <label>

                Item name

                <input value={itemForm.title} onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })} placeholder="e.g. Black wallet" required />

              </label>

              <label>

                Description

                <textarea value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} placeholder="Describe the item and its identifiable features" required rows={4} />

              </label>

              <label>

                Category

                <select value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })} required>

                  <option value="">Select a category</option>

                  {["Wallet", "Phone", "Keys", "ID Card", "Bag", "Electronics", "Clothing", "Books", "Jewellery", "Other"].map((category) => (

                    <option key={category} value={category}>{category}</option>

                  ))}

                </select>

              </label>

              <label>

                Location

                <input value={itemForm.location} onChange={(e) => setItemForm({ ...itemForm, location: e.target.value })} placeholder="Where was it lost or found?" required />

              </label>

              <label>

                Date and time

                <input type="datetime-local" value={itemForm.item_date} onChange={(e) => setItemForm({ ...itemForm, item_date: e.target.value })} required />

              </label>
              <label>
  Item photo {reportType === "found" ? "(required)" : "(optional)"}
  <input
    type="file"
    accept="image/jpeg,image/png,image/webp"
    required={reportType === "found"}
    onChange={(event) => {
      const file = event.target.files?.[0];

      if (!file) {
        setItemPhoto(null);
        setPhotoPreview("");
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setItemPhoto(null);
        setPhotoPreview("");
        event.target.value = "";
        setMessage("The image must be 5 MB or smaller.");
        return;
      }

      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      ) {
        setItemPhoto(null);
        setPhotoPreview("");
        event.target.value = "";
        setMessage("Choose a JPEG, PNG, or WebP image.");
        return;
      }

      setItemPhoto(file);
      setPhotoPreview(URL.createObjectURL(file));
      setMessage("");
    }}
  />

  <small>JPEG, PNG, or WebP · Maximum 5 MB</small>
</label>

{photoPreview && (
  <div className="match-item">
    <p><strong>Photo preview</strong></p>
    <img
      src={photoPreview}
      alt="Selected item preview"
      style={{
        display: "block",
        width: "100%",
        maxHeight: "260px",
        objectFit: "contain",
        borderRadius: "12px",
      }}
    />
    <button
      type="button"
      className="secondary-button"
      onClick={() => {
        URL.revokeObjectURL(photoPreview);
        setPhotoPreview("");
        setItemPhoto(null);
      }}
    >
      Remove photo
    </button>
  </div>
)}

              {message && <p className="message">{message}</p>}

              <button className="primary-button full-width" disabled={busy}>

                {busy ? "Submitting..." : `Submit ${reportType} report`}

              </button>

              <button type="button" className="secondary-button full-width" onClick={() => go("workspace")}>Cancel</button>

            </form>

          </section>

        </main>

      )}



      {page === "report-success" && user && (

        <main className="auth-page">

          <section className="auth-card">

            <p className="eyebrow">REPORT SUBMITTED</p>

            <h1>You're one step closer.</h1>

            <p className="hero-text">Your report has been saved. ItemTrace can now look for potential matches.</p>

            {message && <p className="message">{message}</p>}

            <button className="primary-button full-width" onClick={loadMatches}>Discover matches</button>

            <button className="secondary-button full-width" onClick={loadMyItems}>View my reports</button>

            <button className="text-button" onClick={() => go("workspace")}>Back to workspace</button>

          </section>

        </main>

      )}



      {page === "my-items" && user && (

        <main className="workspace-page">

          <section className="workspace-header">

            <p className="eyebrow">YOUR REPORTS</p>

            <h1>My reports.</h1>

            <p>Keep track of the items you've reported.</p>

            <button className="secondary-button" onClick={() => go("workspace")}>? Back to workspace</button>

          </section>

          {message && <p className="message">{message}</p>}

          {itemsLoading ? <p>Loading your reports...</p> : items.length ? (

            <section className="workspace-grid">

              {items.map((item) => (

                <article className="feature-card" key={item.id}>

                  <p className="feature-number">{(item.report_type || "item").toUpperCase()} REPORT</p>

                  <h2>{item.title}</h2>
                  {item.image_url && (
  <img
    src={imageSrc(item.image_url)}
    alt={item.title || "Reported item"}
    loading="lazy"
    style={{
      width: "100%",
      maxHeight: "240px",
      objectFit: "contain",
      borderRadius: "12px",
    }}
  />
)}

                  <p>{item.description}</p>

                  <p><strong>Category:</strong> {item.category}</p>

                  <p><strong>Location:</strong> {item.location}</p>

                  <p><strong>Date:</strong> {item.item_date ? new Date(item.item_date).toLocaleString() : "Not available"}</p>

                  <p><strong>Status:</strong> {item.status || "Open"}</p>

                  <p><strong>Report ID:</strong> {item.id}</p>

                </article>

              ))}

            </section>

          ) : !message ? <p>No reports to display yet.</p> : null}

        </main>

      )}




      {page === "matches" && user && (
        <main className="workspace-page match-page">
          <section className="workspace-header">
            <p className="eyebrow">SMART MATCHING</p>
            <h1>Potential matches.</h1>
            <p>
              Compare lost and found reports, review the matching signals,
              and verify ownership privately.
            </p>
            <button
              className="secondary-button"
              onClick={() => go("workspace")}
            >
              ? Back to workspace
            </button>
          </section>

          <div className="match-warning match-page-warning">
            A matching score is a suggestion, not proof of ownership.
            Confirm private details before returning an item.
          </div>

          {message && <p className="message">{message}</p>}

          {matchesLoading ? (
            <div className="match-empty-state">
              <p>Searching for potential matches...</p>
            </div>
          ) : matches.length ? (
            <section className="match-results-list">
              {matches.map((match, index) => {
                const lost =
                  match.lost_item || match.lost || match.lost_report || {};
                const found =
                  match.found_item || match.found || match.found_report || {};

                const score =
                  match.score ??
                  match.match_score ??
                  match.similarity_score ??
                  0;

                const factors =
                  match.matching_factors ||
                  match.factors ||
                  match.details ||
                  {};

                const selected =
                  selectedMatchIds &&
                  Number(lost.id) === selectedMatchIds.lostId &&
                  Number(found.id) === selectedMatchIds.foundId;


                const getItemImageSrc = (item) => {
                  const imageRaw =
                    item.image_url ||
                    item.image_path ||
                    item.photo_url ||
                    item.image ||
                    item.photo ||
                    "";

                  if (!imageRaw) return "";
                  if (/^https?:\/\//i.test(imageRaw)) return imageRaw;

                  return `${API}${imageRaw.startsWith("/") ? "" : "/"}${imageRaw}`;
                };

                const lostImageSrc = getItemImageSrc(lost);
                const foundImageSrc = getItemImageSrc(found);

                console.log("Match images:", {
                  lostId: lost.id,
                  lostImage: lost.image_url,
                  foundId: found.id,
                  foundImage: found.image_url,
                });
                const formatDate = (value) => {
                  if (!value) return "Not available";
                  const date = new Date(value);
                  return Number.isNaN(date.getTime())
                    ? String(value)
                    : date.toLocaleDateString();
                };

                const formatPercent = (value) => {
                  if (value === null || value === undefined || value === "") {
                    return null;
                  }
                  const parsed =
                    typeof value === "number"
                      ? value
                      : parseFloat(String(value).replace("%", "").trim());

                  return Number.isFinite(parsed) ? parsed : null;
                };

                const signals = [
                  [
                    "Text similarity",
                    factors.text_similarity ??
                      factors.text_score ??
                      factors.text ??
                      match.text_similarity ??
                      match.text_score,
                  ],
                  [
                    "Category similarity",
                    factors.category_similarity ??
                      factors.category_score ??
                      factors.category ??
                      match.category_similarity ??
                      match.category_score,
                  ],
                  [
                    "Location similarity",
                    factors.location_similarity ??
                      factors.location_score ??
                      factors.location ??
                      match.location_similarity ??
                      match.location_score,
                  ],
                  [
                    "Date similarity",
                    factors.date_similarity ??
                      factors.date_score ??
                      factors.date ??
                      match.date_similarity ??
                      match.date_score,
                  ],
                ];

                return (
                  <article
                    className={`match-result-card ${
                      selected ? "selected-match" : ""
                    }`}
                    key={`${lost.id}-${found.id}-${index}`}
                  >
                    <header className="match-result-header">
                      <div>
                        <p className="match-kicker">
                          POTENTIAL MATCH #{index + 1}
                        </p>
                        <h2 className="match-result-title">
                          Possible item match
                        </h2>
                        <p className="match-result-subtitle">
                          Lost report #{lost.id ?? "—"} · Found report #
                          {found.id ?? "—"}
                        </p>
                      </div>

                      <div className="match-score-badge">
                        <strong>{Number(score).toFixed(1)}%</strong>
                        <span>Match score</span>
                      </div>
                    </header>

                    <div className="match-comparison-grid">
                      <section className="match-item-panel">
                        <div className="match-panel-heading">
                          <span className="match-type-dot lost-dot" />
                          <span>LOST ITEM</span>
                        </div>


                        <h3>{lost.title || "Lost item"}</h3>

                        {lostImageSrc ? (
                          <img
                            className="match-item-image"
                            src={lostImageSrc}
                            alt={lost.title || "Lost item"}
                            loading="lazy"
                            onError={(event) => {
                              console.error(
                                "Lost item image failed to load:",
                                event.currentTarget.src
                              );
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <div className="match-image-placeholder">
                            <span aria-hidden="true">?</span>
                            <span>No photo available</span>
                          </div>
                        )}

                        <p className="match-description">
                          {lost.is_my_report
                            ? lost.description || "No description available"
                            : "Private details are hidden until ownership verification."}
                        </p>


                        <div className="match-item-details">
                          <div className="match-detail-row">
                            <span>Category</span>
                            <strong>{lost.category || "Not specified"}</strong>
                          </div>
                          <div className="match-detail-row">
                            <span>Location</span>
                            <strong>{lost.location || "Not specified"}</strong>
                          </div>
                          <div className="match-detail-row">
                            <span>Date</span>
                            <strong>{formatDate(lost.item_date)}</strong>
                          </div>
                          <div className="match-detail-row">
                            <span>Report ID</span>
                            <strong>#{lost.id ?? "—"}</strong>
                          </div>
                        </div>
                      </section>

                      <section className="match-item-panel">
                        <div className="match-panel-heading">
                          <span className="match-type-dot found-dot" />
                          <span>FOUND ITEM</span>
                        </div>

                        <h3>{found.title || "Found item"}</h3>

                        {foundImageSrc ? (
                          <img
                            className="match-item-image"
                            src={foundImageSrc}
                            alt={found.title || "Found item"}
                            loading="lazy"
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <div className="match-image-placeholder">
                            <span aria-hidden="true">?</span>
                            <span>No photo available</span>
                          </div>
                        )}

                        <p className="match-description">
                          Private details are hidden until ownership verification.
                        </p>

                        <div className="match-item-details">
                          <div className="match-detail-row">
                            <span>Category</span>
                            <strong>{found.category || "Not specified"}</strong>
                          </div>
                          <div className="match-detail-row">
                            <span>Location</span>
                            <strong>{found.location || "Not specified"}</strong>
                          </div>
                          <div className="match-detail-row">
                            <span>Date</span>
                            <strong>{formatDate(found.item_date)}</strong>
                          </div>
                          <div className="match-detail-row">
                            <span>Report ID</span>
                            <strong>#{found.id ?? "—"}</strong>
                          </div>
                        </div>
                      </section>
                    </div>

                    <section className="match-signals-panel">
                      <div className="match-signals-heading">
                        <div>
                          <h3>Matching details</h3>
                          <p>How the two reports compare</p>
                        </div>
                      </div>

                      <div className="match-signals-grid">
                        {signals.map(([label, value]) => {
                          const percent = formatPercent(value);

                          return (
                            <div className="match-signal" key={label}>
                              <div className="match-signal-label">
                                <span>{label}</span>
                                <strong>
                                  {percent === null
                                    ? "—"
                                    : `${percent.toFixed(1)}%`}
                                </strong>
                              </div>
                              <div
                                className="match-signal-track"
                                role="presentation"
                              >
                                <div
                                  className="match-signal-fill"
                                  style={{
                                    width:
                                      percent === null
                                        ? "0%"
                                        : `${Math.max(
                                            0,
                                            Math.min(100, percent)
                                          )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <p className="match-image-similarity">
                        <span>Image similarity</span>
                        <strong>
                          {formatPercent(
                            factors.image_similarity ??
                              factors.image_score ??
                              match.image_similarity ??
                              match.image_score
                          ) === null
                            ? "Not available"
                            : `${formatPercent(
                                factors.image_similarity ??
                                  factors.image_score ??
                                  match.image_similarity ??
                                  match.image_score
                              ).toFixed(1)}%`}
                        </strong>
                      </p>
                    </section>

                    <footer className="match-result-footer">
                      <p>
                        <strong>Next step:</strong> Confirm ownership
                        separately. Never rely on the score alone.
                      </p>
                      <button
                        type="button"
                        className="primary-button match-claim-button"
                        onClick={() => openClaim(match)}
                      >
                        Claim ownership / Verify ?
                      </button>
                    </footer>
                  </article>
                );
              })}
            </section>
          ) : (
            !message && (
              <div className="match-empty-state">
                <h2>No potential matches yet</h2>
                <p>
                  Submit lost and found reports, then refresh to check again.
                </p>
              </div>
            )
          )}

          <div className="match-refresh-row">
            <button
              type="button"
              className="secondary-button"
              onClick={loadMatches}
              disabled={matchesLoading}
            >
              {matchesLoading ? "Searching..." : "? Refresh matches"}
            </button>
          </div>
        </main>
      )}




      {page === "claim-form" && user && claimMatch && (

        <main className="auth-page">

          <section className="auth-card">

            <p className="eyebrow">PRIVATE OWNERSHIP VERIFICATION</p>

            <h1>Submit an ownership claim.</h1>

            <p className="hero-text">Submit your claim and any supporting evidence. The found-item owner will send you a private question.</p>



            <div className="match-item">

              <p><strong>Your lost report:</strong> {claimMatch.lostTitle} (#{claimMatch.lostId})</p>

              <p><strong>Potential found report:</strong> {claimMatch.foundTitle} (#{claimMatch.foundId})</p>

            </div>



            <form onSubmit={submitClaim}>

<label>

                Additional evidence description (optional)

                <textarea value={claimForm.evidence_description} onChange={(e) => setClaimForm({ ...claimForm, evidence_description: e.target.value })} placeholder="Describe any additional evidence you can provide" maxLength={3000} rows={3} />

              </label>

              <p className="match-warning">Do not include passwords, government ID numbers, or other highly sensitive information. Only share evidence relevant to proving ownership.</p>

              {message && <p className="message">{message}</p>}

              <button className="primary-button full-width" disabled={busy}>{busy ? "Submitting..." : "Submit private claim"}</button>

              <button type="button" className="secondary-button full-width" onClick={() => go("matches")}>Cancel</button>

            </form>

          </section>

        </main>

      )}



      {(page === "my-verifications" || page === "owner-verifications") && user && (

        <main className="workspace-page">

          <section className="workspace-header">

            <p className="eyebrow">OWNERSHIP VERIFICATION</p>

            <h1>
              {page === "my-verifications" ? "My Claims" : "Claim Requests"}
            </h1>



              <p>
                {page === "my-verifications"
                  ? "Track your submitted claims and view the final decisions."
                  : "Review claimants' answers and decide whether to approve or reject their claims."}
              </p>

            <div className="notification-page-actions">

              <button className="secondary-button" onClick={() => go("workspace")}>? Back to workspace</button>

              <button

                className="secondary-button"

                disabled={verificationLoading}

                onClick={

                  page === "my-verifications"
                    ? loadMyVerifications
                    : loadOwnerVerifications

                }

              >

                Refresh

              </button>

            </div>

          </section>



          {message && <p className="message">{message}</p>}



          {verificationLoading ? <p>Loading verification requests...</p> : verificationRequests.length ? (

            <section className="workspace-grid">

              {verificationRequests.map((request) =>

                renderVerificationCard(

                  request,

                  page === "my-verifications" ? "claimant" : "owner"

                )

              )}

            </section>

          ) : !message ? (

            <section className="notification-empty">

              <h2>No verification requests</h2>

              <p>Requests will appear here when available.</p>

            </section>

          ) : null}

        </main>

      )}



      {page === "notifications" && user && (

        <main className="workspace-page notifications-page">

          <section className="workspace-header">

            <p className="eyebrow">ITEMTRACE UPDATES</p>

            <h1>Your notifications.</h1>

            <p>Updates about matches, claims, and reports appear here.</p>

            <div className="notification-page-actions">

              <button className="secondary-button" onClick={loadNotifications} disabled={notificationsLoading}>

                {notificationsLoading ? "Refreshing..." : "Refresh notifications"}

              </button>

              <button className="secondary-button" onClick={() => go("workspace")}>? Back to workspace</button>

            </div>

          </section>



          {notificationsError && <p className="notification-error" role="alert">{notificationsError}</p>}



          {notificationsLoading ? <p>Loading notifications...</p> : notifications.length ? (

            <section className="notification-list">

              <div className="notification-filters">

                {[

                  ["all", `All (${notifications.length})`],

                  ["unread", `Unread (${notifications.filter((n) => !n.is_read).length})`],

                  ["read", `Read (${notifications.filter((n) => n.is_read).length})`],

                ].map(([value, label]) => (

                  <button key={value} type="button" className={`notification-filter ${notificationFilter === value ? "active" : ""}`} onClick={() => setNotificationFilter(value)}>

                    {label}

                  </button>

                ))}

              </div>



              {notifications.filter((n) => notificationFilter === "all" || (notificationFilter === "unread" ? !n.is_read : n.is_read)).map((notification) => (

                <article className={`notification-card ${notification.is_read ? "is-read" : "is-unread"}`} key={notification.id}>

                  <div className="notification-card-heading">

                    <h2>{notification.title || "ItemTrace update"}</h2>

                    <span className="notification-status">{notification.is_read ? "Read" : "Unread"}</span>

                  </div>

                  <p>{notification.message || "You have a new update."}</p>

                  {notification.created_at && <p className="notification-date">{new Date(notification.created_at).toLocaleString()}</p>}

                  <div className="notification-page-actions">

                    <button className="secondary-button" onClick={() => openNotificationMatch(notification)}>Open related page</button>

                    {!notification.is_read && (

                      <button className="notification-read-button" onClick={() => markNotificationRead(notification.id)}>Mark as read</button>

                    )}

                  </div>

                </article>

              ))}

            </section>

          ) : (

            <section className="notification-empty">

              <h2>No notifications yet</h2>

              <p>New updates will appear here when available.</p>

            </section>

          )}

        </main>

      )}



      <footer>

        <p>ItemTrace · Helping lost items find their way home.</p>

      </footer>

    </div>

  );

}



export default App;


