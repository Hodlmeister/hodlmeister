---
layout: home

hero:
  name: Hodlmeister
  text: Your Bitcoin portfolio, on your own machine.
  tagline: A self-hosted dashboard computed from your own trade ledger. Runs on your PC or your NAS. No account, no cloud, no tracking.
  image:
    src: /favicon.svg
    alt: Hodlmeister
  actions:
    - theme: brand
      text: Get started
      link: /quick-start
    - theme: alt
      text: What is it?
      link: /introduction
    - theme: alt
      text: Live demo
      link: https://hodlmeister.github.io/hodlmeister/demo/
      target: _self

features:
  - icon: ₿
    title: Bitcoin first
    details: Value, profit and loss, cost basis and break-even, the BTC chart with every one of your trades, bull and bear phases, and a forecast at any price you pick.
  - icon: 🔒
    title: Your data stays home
    details: Your ledger is a file on your disk. The app sends it nowhere; your browser only asks public APIs for prices of coin symbols on dates.
  - icon: 📒
    title: A ledger you own
    details: Plain SQL files you can read, diff, back up and load into any database. No lock-in, no proprietary format, no sync service.
  - icon: 🤖
    title: Import with AI
    details: Ready-made prompts let an AI assistant write an import script for your exchange's CSV or API. You run it locally on your real files.
  - icon: 🗄️
    title: Runs on your NAS
    details: One small Docker image for Synology, QNAP, Unraid, TrueNAS or a Raspberry Pi. Replace a file, reload the page, done.
  - icon: 🌍
    title: Altcoins and any currency
    details: BTC plus the top 20 altcoins out of the box, more with one line. Money in USD, EUR, GBP, CHF, CZK, PLN and 22 more.
---

<script setup>
import { withBase } from 'vitepress'
</script>

<div class="shots">

<h2>See it with example data</h2>

<figure>
  <img :src="withBase('/screenshots/home-dark.webp')" alt="Home: the whole portfolio over a 3D particle scene" loading="lazy" />
  <figcaption>Home: your whole portfolio at a glance, plus the live Bitcoin network from mempool.space.</figcaption>
</figure>

<figure>
  <img :src="withBase('/screenshots/bitcoin-chart-dark.webp')" alt="BTC price chart with every buy and sell, average buy and break-even lines, bull and bear phases" loading="lazy" />
  <figcaption>Every buy and sell on the BTC chart, with your average buy price, break-even and the market's bull and bear phases.</figcaption>
</figure>

<div class="pair">
  <figure>
    <img :src="withBase('/screenshots/bitcoin-light.webp')" alt="Bitcoin tab in the light theme" loading="lazy" />
    <figcaption>Bitcoin: holdings, realized and unrealized P/L, cost basis.</figcaption>
  </figure>
  <figure>
    <img :src="withBase('/screenshots/altcoins-dark.webp')" alt="Altcoins tab with a card per coin" loading="lazy" />
    <figcaption>Altcoins: a card per coin, allocation and an altcoin-season forecast.</figcaption>
  </figure>
</div>

</div>
