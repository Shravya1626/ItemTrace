# ItemTrace 🔎

### Lost Today. Found Tomorrow.

**ItemTrace** is an AI-assisted lost-and-found platform designed to help
people identify potentially matching lost and found items and support a
structured ownership-verification process.

Instead of relying only on manual descriptions or scrolling through
posts, users can submit item reports with relevant details and photos.
ItemTrace compares available information and presents potential matches
for review.

------------------------------------------------------------------------

## 🌐 Live Application

  -------------------------------------------------------------------------------
  Component                           Link
  ----------------------------------- -------------------------------------------
  Frontend                            https://item-trace.vercel.app/

  Backend API                         https://itemtrace-api.onrender.com

  API Documentation (Swagger)         https://itemtrace-api.onrender.com/docs

  API Health Check                    https://itemtrace-api.onrender.com/health

  GitHub Repository                   https://github.com/Shravya1626/ItemTrace
  -------------------------------------------------------------------------------

> **Deployment note:** The backend and database use free-tier hosting.
> Free services may take time to wake up after inactivity, and free
> database plans have storage-retention limitations. Do not use the
> deployed instance as the only copy of important data.

------------------------------------------------------------------------

## 📌 Problem Statement

Lost belongings are often difficult to recover because information about
lost and found items is scattered across messages, notice boards, social
media posts, and informal communication.

Manual searching can be time-consuming, and a description alone may not
be enough to establish whether an item belongs to a claimant.

ItemTrace addresses this problem through:

-   Structured lost-item and found-item reporting.
-   Automated comparison of item descriptions and available attributes.
-   Photo-based visual similarity when both reports include photos.
-   A separate ownership-verification workflow to help avoid incorrect
    claims.

## 🎯 Objectives

-   Make it easier to report lost and found belongings.
-   Identify potentially matching reports using text, metadata, and
    image information.
-   Display match results to help users review likely matches.
-   Support a question-and-response process for ownership verification.
-   Provide a centralized platform for managing reports and
    notifications.

## ✨ Key Features

### 1. User Authentication

-   User registration and login.
-   Token-based authentication using JWT.
-   Authenticated access to user-specific information and actions.

### 2. Lost and Found Item Reporting

-   Submit lost-item reports with item details.
-   Submit found-item reports with item details and a photo.
-   View available item reports.
-   View reports submitted by the logged-in user.

### 3. AI-Assisted Item Matching

-   Compare item descriptions using TF-IDF text similarity.
-   Compare normalized metadata to identify relevant similarities.
-   Use visual image similarity when both reports have photos.
-   Present potential matches with a similarity score for review.

### 4. Ownership Verification

-   Initiate a verification request for a potential match.
-   Support questions from the item owner.
-   Allow the claimant to submit answers.
-   Allow the owner to make a decision on the verification request.

### 5. Notifications

-   Retrieve notifications for the logged-in user.
-   Mark notifications as read.
-   Display in-application updates related to platform activity.

> ItemTrace provides matching assistance, not proof of ownership. A high
> similarity score does not automatically establish that an item belongs
> to a particular person.

------------------------------------------------------------------------

## 🧠 Matching Approach

ItemTrace uses multiple kinds of available information to identify
potentially related lost and found reports.

### Text similarity

The item descriptions are compared using **TF-IDF (Term
Frequency--Inverse Document Frequency)**. This helps identify overlap in
the words and terms used to describe items.

### Metadata comparison

Available item attributes are normalized and compared to identify
relevant similarities between reports.

### Visual similarity

When both reports contain photos, image-based visual similarity is used
as an additional matching signal.

### Match results

The matching process returns potential matches with a similarity score.
The score is intended to support review and prioritization; it should
not be interpreted as a probability of ownership.

------------------------------------------------------------------------

## 🔐 Ownership Verification Workflow

Matching two reports is only the first step. ItemTrace keeps ownership
verification as a separate process.

A typical verification flow is:

1.  A potential match is identified.
2.  A verification request is initiated.
3.  The owner can ask a question to help verify the claim.
4.  The claimant submits an answer.
5.  The owner reviews the response and makes a decision.

This additional step is intended to reduce incorrect handovers. Users
should avoid sharing sensitive personal information in public item
descriptions.

------------------------------------------------------------------------

## 🏗️ System Architecture

``` text
                 ┌──────────────────────────┐
                 │       User / Browser     │
                 └────────────┬─────────────┘
                              │
                              ▼
                 ┌──────────────────────────┐
                 │   React Frontend         │
                 │   Vite                   │
                 │   Deployed on Vercel     │
                 └────────────┬─────────────┘
                              │ HTTP / REST API
                              ▼
                 ┌──────────────────────────┐
                 │   FastAPI Backend        │
                 │   Deployed on Render     │
                 ├──────────────────────────┤
                 │ Authentication           │
                 │ Item Management          │
                 │ Matching                 │
                 │ Verification             │
                 │ Notifications             │
                 └────────────┬─────────────┘
                              │
                              ▼
                 ┌──────────────────────────┐
                 │      PostgreSQL          │
                 │      Database            │
                 └──────────────────────────┘
```

## 🛠️ Technology Stack

  Layer                          Technologies
  ------------------------------ ----------------------------------------------
  Frontend                       React, JavaScript, Vite, CSS
  Backend                        Python, FastAPI, Uvicorn
  Database                       PostgreSQL
  Authentication                 JWT
  Text matching                  TF-IDF
  Additional matching            Metadata comparison, visual image similarity
  Frontend hosting               Vercel
  Backend and database hosting   Render
  API testing/documentation      Swagger UI
  Development tools              Visual Studio Code, Git, GitHub

------------------------------------------------------------------------

## 📁 Project Structure

``` text
ItemTrace/
│
├── backend/
│   ├── auth.py
│   ├── create_tables.py
│   ├── database.py
│   ├── main.py
│   ├── models.py
│   ├── requirements.txt
│   └── test_db.py
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── App.css
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .gitignore
│   ├── README.md
│   ├── eslint.config.js
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json
│   └── vite.config.js
│
├── .gitignore
└── README.md
```

------------------------------------------------------------------------

## 🔌 Backend API Endpoints

The backend exposes REST API endpoints through FastAPI. Interactive
documentation is available at:

**https://itemtrace-api.onrender.com/docs**

  ----------------------------------------------------------------------------------------------------
  Method                  Endpoint                                             Purpose
  ----------------------- ---------------------------------------------------- -----------------------
  GET                     `/`                                                  Root endpoint

  GET                     `/health`                                            Health check

  POST                    `/register`                                          Register a user

  POST                    `/login`                                             Authenticate a user

  GET                     `/me`                                                Get the authenticated
                                                                               user's details

  POST                    `/items`                                             Create an item report

  POST                    `/items/with-photo`                                  Create an item report
                                                                               with a photo

  GET                     `/items`                                             Retrieve item reports

  GET                     `/my-items`                                          Retrieve the current
                                                                               user's reports

  GET                     `/matches`                                           Retrieve potential item
                                                                               matches

  GET                     `/notifications`                                     Retrieve notifications

  PATCH                   `/notifications/{notification_id}/read`              Mark a notification as
                                                                               read

  POST                    `/verifications`                                     Create a verification
                                                                               request

  GET                     `/verifications/mine`                                Retrieve the user's
                                                                               verification requests

  GET                     `/verifications/owner`                               Retrieve verification
                                                                               requests requiring
                                                                               owner review

  POST                    `/verifications/{verification_id}/claimant-answer`   Submit a claimant's
                                                                               answer

  POST                    `/verifications/{verification_id}/owner-question`    Submit an owner's
                                                                               question

  POST                    `/verifications/{verification_id}/owner-decision`    Submit the owner's
                                                                               decision
  ----------------------------------------------------------------------------------------------------

------------------------------------------------------------------------

## ⚙️ Environment Variables

Configure the following environment variables for the backend:

  -----------------------------------------------------------------------
  Variable                            Purpose
  ----------------------------------- -----------------------------------
  `DATABASE_URL`                      PostgreSQL database connection URL

  `JWT_SECRET_KEY`                    Secret key used for JWT
                                      authentication

  `VERIFICATION_ENCRYPTION_KEY`       Key used by the
                                      verification-related encryption
                                      functionality
  -----------------------------------------------------------------------

Keep secret values private. Do not commit production credentials,
tokens, or private keys to GitHub.

The frontend should be configured with the backend API base URL using
the environment-variable name expected by the frontend code.

------------------------------------------------------------------------

## 💻 Run Locally

### Prerequisites

-   Python installed
-   Node.js and npm installed
-   PostgreSQL database
-   Git

### 1. Clone the repository

``` bash
git clone https://github.com/Shravya1626/ItemTrace.git
cd ItemTrace
```

### 2. Set up the backend

``` bash
cd backend
python -m venv venv
```

Activate the virtual environment.

**Windows PowerShell:**

``` powershell
.\venv\Scripts\Activate.ps1
```

\*\* macOS / Linux:\*\*

``` bash
source venv/bin/activate
```

Install the Python dependencies:

``` bash
pip install -r requirements.txt
```

Configure the required backend environment variables, including the
PostgreSQL connection URL and secret keys.

Start the backend:

``` bash
uvicorn main:app --reload
```

The API will normally be available at:

``` text
http://127.0.0.1:8000
```

Open the interactive API documentation:

``` text
http://127.0.0.1:8000/docs
```

### 3. Set up the frontend

Open a separate terminal:

``` bash
cd frontend
npm install
npm run dev
```

Vite will display the local frontend URL in the terminal. Open that URL
in your browser.

------------------------------------------------------------------------

## 🚀 Deployment

ItemTrace is deployed using:

-   **Frontend:** Vercel
-   **Backend:** Render
-   **Database:** Render PostgreSQL

### Frontend

1.  Import the GitHub repository into Vercel.
2.  Set the frontend project root directory to `frontend`.
3.  Configure the frontend's backend API URL as required by the source
    code.
4.  Deploy the project.

### Backend

1.  Create a Python web service on Render using the repository.
2.  Set the backend root directory to `backend`.
3.  Install dependencies from `requirements.txt`.
4.  Configure the required environment variables.
5.  Use the following start command:

``` bash
uvicorn main:app --host 0.0.0.0 --port $PORT
```

### Database

1.  Create a PostgreSQL database on Render.
2.  Configure `DATABASE_URL` in the backend service.
3.  Ensure the backend uses the database connection string supplied by
    the hosting provider.

------------------------------------------------------------------------

## 🧪 Testing and Validation

The deployed API was checked through its health endpoint and Swagger UI.
Authentication and item-reporting endpoints were exercised, and a sample
pair of lost and found reports returned a match score of **97.8**.

This is a sample test result, not a guarantee that every matching case
will produce the same score or a correct match.

The ownership-verification endpoints are available, but the complete
end-to-end workflow across two different user accounts should be tested
before treating that workflow as fully validated.

------------------------------------------------------------------------

## 🔒 Security and Privacy Considerations

-   Authentication is handled using JWT.
-   Backend secrets and encryption keys should be configured through
    environment variables.
-   Production credentials must not be committed to the repository.
-   Similarity scores should be treated as suggestions, not ownership
    confirmation.
-   Avoid putting sensitive personal details in public item
    descriptions.
-   Verification decisions should be reviewed carefully before an item
    is handed over.

------------------------------------------------------------------------

## 🔮 Future Improvements

Potential improvements include:

-   More robust semantic text matching.
-   Improved image feature extraction and comparison.
-   Better match ranking and filtering.
-   A more comprehensive multi-user verification test suite.
-   Additional administrative review and moderation tools.
-   Stronger production monitoring, backups, and deployment reliability.
-   Improved accessibility and mobile user experience.

------------------------------------------------------------------------

## 🌱 Vision

**Find the right match. Verify the right owner. Return the right item.**

ItemTrace aims to make lost-and-found reporting more organized and make
the process of identifying and verifying potential item matches easier.

------------------------------------------------------------------------

## 👩‍💻 Author

**Shravya R**

-   GitHub: https://github.com/Shravya1626
-   Project: https://github.com/Shravya1626/ItemTrace

------------------------------------------------------------------------

```{=html}
<p align="center">
```
Made with purpose to help lost belongings find their way home.
```{=html}
</p>
```
