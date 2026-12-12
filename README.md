# Leaf Health Check

A Streamlit app that checks a leaf photo for possible plant diseases using the
Pl@ntNet disease-identification API.

## Requirements

- Python 3.9 or newer
- A free Pl@ntNet account and API key. Create one at
  [my.plantnet.org/signup](https://my.plantnet.org/signup).

The API has a daily request quota, and disease identification supports a
limited set of plant species and conditions.

## Run locally

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install -r requirements.txt
streamlit run app.py
```

Set the API key in Streamlit secrets. For local development, create
`.streamlit/secrets.toml`:

```toml
PLANTNET_API_KEY = "your-api-key"
```

For Streamlit Community Cloud, add the same entry in the app's **Settings >
Secrets**. The local secrets file is ignored by Git. You can also set
`PLANTNET_API_KEY` as an environment variable.

If you previously published an API key in the source code, revoke it and create
a replacement before deploying.
