import os
from typing import Any

import requests
import streamlit as st


API_URL = "https://my-api.plantnet.org/v2/diseases/identify"
REQUEST_TIMEOUT = 45


def get_api_key() -> str:
    """Read the Pl@ntNet key from Streamlit secrets or the environment."""
    try:
        return st.secrets["PLANTNET_API_KEY"].strip()
    except (FileNotFoundError, KeyError):
        return os.environ.get("PLANTNET_API_KEY", "").strip()


def identify_disease(image_bytes: bytes, filename: str, api_key: str) -> dict[str, Any]:
    """Submit one leaf image to the Pl@ntNet disease identification API."""
    response = requests.post(
        API_URL,
        params={"api-key": api_key, "lang": "en", "nb-results": 5},
        data={"organs": "leaf"},
        files={"images": (filename, image_bytes)},
        timeout=REQUEST_TIMEOUT,
    )
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
        raise ValueError(
            "The API returned an unexpected response. Please try again.")
    return payload


def show_results(payload: dict[str, Any]) -> None:
    results = payload["results"]
    if not results:
        st.info("No likely disease was found. Try a sharper photo with the affected leaf filling more of the frame.")
        return

    with st.container(key="diagnosis-results"):
        st.subheader("Possible matches")
        st.caption(
            "Ranked by confidence. Suggestions only—not a confirmed diagnosis.")

        for index, result in enumerate(results, start=1):
            name = result.get("description") or result.get(
                "name") or "Unlabeled result"
            score = result.get("score")
            with st.container(border=True):
                title_column, score_column = st.columns([3, 1])
                with title_column:
                    st.markdown(f"#### {index}. {name}")
                    code = result.get("name")
                    if code and code != name:
                        st.caption(f"EPPO code: {code}")

                if isinstance(score, (int, float)):
                    score_column.metric("Confidence", f"{score:.0%}")

                references = result.get("images") or []
                if references:
                    citation = references[0].get("citation")
                    if citation:
                        st.caption(f"Reference image: {citation}")

        remaining = payload.get("remainingIdentificationRequests")
        if isinstance(remaining, int):
            st.caption(f"API requests remaining today: {remaining}")


st.set_page_config(
    page_title="Leaf Health Check",
    page_icon="🌿",
    layout="centered",
)

st.markdown(
    """
    <style>
    .stApp {
        background:
            radial-gradient(ellipse at 15% 0%, rgba(80, 160, 105, .13), transparent 34rem),
            #f7faf7;
    }
    .block-container { max-width: 820px; padding-top: 3rem; padding-bottom: 4rem; }
    .hero {
        padding: 2rem 2.2rem;
        margin-bottom: 1.5rem;
        border: 1px solid #dce9df;
        border-radius: 22px;
        background: linear-gradient(130deg, #edf7ee, #ffffff 68%);
    }
    .eyebrow {
        color: #2f7850;
        font-size: .78rem;
        font-weight: 700;
        letter-spacing: .12em;
        text-transform: uppercase;
    }
    .hero h1 { margin: .45rem 0 .55rem; color: #173c28; }
    .hero p { color: #53685b; font-size: 1.05rem; margin-bottom: 0; }
    .st-key-diagnosis-results { color: #111827; }
    .st-key-diagnosis-results [data-testid="stMarkdownContainer"] p,
    .st-key-diagnosis-results [data-testid="stMarkdownContainer"] h4 {
        color: #111827;
    }
    .st-key-diagnosis-results [data-testid="stCaptionContainer"] {
        color: #374151 !important;
    }
    .st-key-diagnosis-results [data-testid="stMetricLabel"],
    .st-key-diagnosis-results [data-testid="stMetricValue"] {
        color: #111827 !important;
    }
    </style>
    """,
    unsafe_allow_html=True,
)

st.markdown(
    """
    <div class="hero">
      <div class="eyebrow">Plant care · AI-assisted</div>
      <h1>Leaf Health Check</h1>
      <p>Upload a clear photo of a leaf to check for possible plant diseases.</p>
    </div>
    """,
    unsafe_allow_html=True,
)

st.markdown("### Upload a leaf photo")
uploaded_image = st.file_uploader(
    "Choose a JPG or PNG image",
    type=["jpg", "jpeg", "png"],
    help="Use a well-lit, focused photo of the affected leaf. One image per check.",
    label_visibility="collapsed",
)

if uploaded_image:
    st.image(uploaded_image, caption=uploaded_image.name,
             use_container_width=True)

check_clicked = st.button(
    "Check leaf health", type="primary", disabled=uploaded_image is None)

if check_clicked and uploaded_image is not None:
    api_key = get_api_key()
    if not api_key:
        st.error(
            "Set PLANTNET_API_KEY in Streamlit secrets or the server environment before identifying an image.")
    else:
        with st.spinner("Checking the leaf image..."):
            try:
                result_payload = identify_disease(
                    uploaded_image.getvalue(),
                    uploaded_image.name,
                    api_key,
                )
            except requests.HTTPError as error:
                status_code = error.response.status_code if error.response is not None else None
                if status_code == 401 or status_code == 403:
                    st.error(
                        "The API key was rejected. Check PLANTNET_API_KEY in Streamlit secrets and try again.")
                elif status_code == 429:
                    st.error(
                        "The daily API quota has been reached. Try again after the quota resets.")
                elif status_code == 404 and error.response is not None:
                    try:
                        api_error = error.response.json()
                    except ValueError:
                        api_error = None
                    if (
                        isinstance(api_error, dict)
                        and api_error.get("message") == "Species not found"
                    ):
                        st.info("Not found")
                    else:
                        message = (
                            f"The disease API returned an error (HTTP {status_code}).")
                        if error.response.text.strip():
                            message += (
                                f" Details: {error.response.text.strip()[:500]}")
                        st.error(message)
                else:
                    message = (
                        f"The disease API returned an error (HTTP {status_code}).")
                    if error.response is not None and error.response.text.strip():
                        message += f" Details: {error.response.text.strip()[:500]}"
                    st.error(message)
            except requests.Timeout:
                st.error("The API took too long to respond. Please try again.")
            except requests.RequestException as error:
                st.error(f"Could not connect to the disease API: {error}")
            except ValueError as error:
                st.error(str(error))
            else:
                show_results(result_payload)

st.divider()
st.caption(
    "For educational guidance only. Photo-based predictions can be wrong and do not replace "
    "advice from a qualified plant-health professional."
)
