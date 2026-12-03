"""Entry point for visitors using a previous Streamlit bookmark."""
import streamlit as st

st.set_page_config(page_title="Encore has moved", page_icon="🎵")
st.title("Encore has moved")
st.write("Find concerts, connect Spotify, and plan your night at Encore’s new address.")
st.link_button("Open Encore", "https://encoreconcerts.vercel.app/", type="primary")
