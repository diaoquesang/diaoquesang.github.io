---
permalink: /
title: ""
layout: default
redirect_from:
  - /about/
  - /about.html
---

{% assign base = page.base %}

<h1 class="section-title" id="about-me">😉 About Me</h1>

{% for p in site.data.about.paragraphs %}
<div class="md-block">{{ p | markdownify }}</div>
{% endfor %}

<div class="badge-row">
  {% for b in site.data.about.badges %}
    <a class="stat-badge" href="{{ b.link }}" target="_blank" rel="noopener" data-key="{{ b.key }}" data-api="{{ b.api | escape }}"><i class="{{ b.icon }}" aria-hidden="true"></i><span class="stat-label">{{ b.label }}</span> <span class="stat-value"></span></a>
  {% endfor %}
</div>

<h1 class="section-title" id="education">📖 Education</h1>

{% for item in site.data.education %}
  {% include entry-card.html item=item %}
  {% comment %}old banner row, replaced by entry-card 2026-10-30:
  {% include timeline-row.html item=item %}
  {% endcomment %}
{% endfor %}

<h1 class="section-title" id="experience">💻 Experience</h1>

{% for item in site.data.experience %}
  {% include entry-card.html item=item %}
{% endfor %}

<h1 class="section-title" id="news">🔥 News</h1>

{% include date-list.html items=site.data.news %}

<h1 class="section-title" id="publications">💡 Publications</h1>

<p class="pub-note">{{ site.data.publications.note_html }}</p>

<h2 class="sub-title">Conference Papers</h2>

{% for item in site.data.publications.conferences.featured %}
  {% include work-card.html item=item %}
{% endfor %}

{% include paper-list.html items=site.data.publications.conferences.list %}

<h2 class="sub-title">Journal Papers</h2>

{% for item in site.data.publications.journals.featured %}
  {% include work-card.html item=item %}
{% endfor %}

{% include paper-list.html items=site.data.publications.journals.list %}

<h2 class="sub-title">Preprint Papers</h2>

{% for item in site.data.publications.preprints.featured %}
  {% include work-card.html item=item %}
{% endfor %}

{% include paper-list.html items=site.data.publications.preprints.list %}

<h1 class="section-title" id="honors">🏅 Honors</h1>

<h2 class="sub-title">Distinctions</h2>

{% include date-list.html items=site.data.honors.distinctions %}

<h2 class="sub-title">Scholarships</h2>

{% include date-list.html items=site.data.honors.scholarships %}

<h1 class="section-title" id="funding">💰 Funding</h1>

{% include date-list.html items=site.data.funding %}

<h1 class="section-title" id="services">🔖 Services</h1>

{% include service-list.html items=site.data.service.conferences journals=site.data.service.journals %}

<h1 class="section-title" id="patents">🔬 Patents</h1>

{% comment %}Two-group layout, replaced 2026-11-19 by one list whose rows carry the
patent type on an italic label line (same as the Software section):
<h2 class="sub-title">CN Invention Patents</h2>

{% include date-list.html items=site.data.patents.invention %}

<h2 class="sub-title">CN Design Patents</h2>

{% include date-list.html items=site.data.patents.design %}
{% endcomment %}

{% include date-list.html items=site.data.patents.list %}

<h1 class="section-title" id="software">📱 Software</h1>

{% comment %}Sub-title variant tried 2026-11-19 and dropped: the section holds one
kind of entry, so the label lives on each card's italic venue line instead.
<h2 class="sub-title">NCAC Computer Software Copyright Registration</h2>
{% endcomment %}

{% for item in site.data.software.featured %}
  {% include work-card.html item=item %}
{% endfor %}

{% include date-list.html items=site.data.software.list %}

<h1 class="section-title" id="competitions">🏇🏻 Competitions</h1>

<h2 class="sub-title">International &amp; National Prizes</h2>

{% include date-list.html items=site.data.competitions.national %}

<h2 class="sub-title">Regional &amp; Provincial Prizes</h2>

{% include date-list.html items=site.data.competitions.regional %}

<h1 class="section-title" id="communities">🧑‍🤝‍🧑 Communities</h1>

{% include community-cards.html items=site.data.communities.links %}

<h1 class="section-title" id="activities">🗓️ Activities</h1>

{% include activities-map.html items=site.data.activities.list %}

{% include date-list.html items=site.data.activities.list %}

<h1 class="section-title" id="mixtape">🎼 Mixtape</h1>

{% comment %} quote card removed 2026-12-16 at his request (data kept in _data/mixtape.yml):
<div class="music-quote">
  <h3>{{ site.data.mixtape.quote_html }}</h3>
  <p class="quote-by">{{ site.data.mixtape.quote_by }}</p>
</div>
{% endcomment %}

{% assign first_track = site.data.mixtape.tracks.first %}
<div class="music-now" style="--now-art: url('{{ base }}{{ first_track.cover }}');">
  <div class="music-showcase">
    <div class="work-media vinyl-stage">
      <div class="vinyl-disc">
        <span class="disc-art" aria-hidden="true" style="background-image: url('{{ base }}{{ first_track.cover }}');"></span>
        <img class="showcase-cover" src="{{ base }}{{ first_track.cover }}" alt="{{ first_track.title }}" loading="lazy">
      </div>
      <button class="queue-track play-fab" data-index="0" aria-label="Play {{ first_track.title }}" title="Play"><i class="fa-solid fa-play"></i></button>
    </div>
  </div>
  <div class="music-now-info">
    <span class="music-now-badge">{{ first_track.album }} {{ first_track.year }}</span>
    <h3 class="music-now-title">{{ first_track.title }}</h3>
    <p class="music-now-artists">{{ first_track.artists }}</p>
  </div>
</div>

<div class="music-search" role="search">
  <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
  <input id="music-search" type="search" placeholder="Search title, artist, album or year" aria-label="Search Mixtape" autocomplete="off" spellcheck="false">
  <button type="button" id="music-search-clear" class="music-search-clear" aria-label="Clear search" hidden><i class="fa-solid fa-xmark"></i></button>
</div>

<div class="music-list scroll-box">
  {% for t in site.data.mixtape.tracks %}
    <button class="queue-track music-row" type="button" data-index="{{ forloop.index0 }}" aria-label="Play {{ t.title }} - {{ t.artists }}">
      <span class="music-row-idx">
        <span class="music-row-num">{{ forloop.index }}</span>
        <span class="music-row-bars" aria-hidden="true"><i></i><i></i><i></i></span>
      </span>
      <span class="music-row-text">
        <span class="music-row-title">{{ t.title }}</span>
        <span class="music-row-artist">{{ t.artists }}</span>
      </span>
    </button>
  {% endfor %}
  <p class="music-empty" id="music-empty" hidden>No matching tracks</p>
</div>
<div class="scroll-hint">⬆ Scrollable</div>

<!-- pre-2026-12-16 cover-card grid (36 cards, ~20,000px tall) — kept for reference;
     copy it back over the block above to restore. {% raw %}
<div class="music-grid">
  {% for t in site.data.mixtape.tracks %}
    <div class="music-card">
      <div class="work-media">
        <span class="badge">{{ t.album }}</span>
        <img src="{{ base }}{{ t.cover }}" alt="{{ t.title }}" loading="lazy">
        <button class="queue-track play-fab" data-index="{{ forloop.index0 }}" aria-label="Play {{ t.title }}" title="Play"><i class="fa-solid fa-play"></i></button>
      </div>
      <div class="work-body">
        <h3 class="work-title">
          {% comment %} B站链接 removed on request 2026-12-09 — title is plain text:
          <a href="{{ t.url }}" target="_blank" rel="noopener">{{ t.title }}</a>
          {% endcomment %}
          {{ t.title }}
        </h3>
        <p class="work-authors">{{ t.artists }}</p>
        {% comment %} album duplicates the cover badge — hidden on request:
        <p class="work-venue"><i>{{ t.album }}</i></p>
        {% endcomment %}
      </div>
    </div>
  {% endfor %}
</div>
{% endraw %} -->
