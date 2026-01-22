/* global Module */

Module.register("MMM-OpenMeteoHourlyGrid", {
	defaults: {
		latitude: 0,
		longitude: 0,

		hoursToShow: 10, // total columns (Now + next hours)
		updateInterval: 10 * 60 * 1000,
		requestTimeout: 10 * 1000,

		units: "metric",
		timeFormat: 24,
		timezone: "auto",
		forecastDays: 2,

		showRain: true,
		showWind: true,
		showUv: true,

		dayNightIcons: true,

		compact: false,
		labelWidth: "6.5em",
		columnMinWidth: "3.2em",
		iconSize: "1.25em"
	},

	getStyles() { return ["MMM-OpenMeteoHourlyGrid.css", "font-awesome.css"]; },

	start() {
		this.dataModel = null;
		this.error = null;
		this.sendSocketNotification("MMM_OMHG_CONFIG", { ...this.config, instanceId: this.identifier });
	},

	socketNotificationReceived(n, p) {
		if (!p || p.instanceId !== this.identifier) return;
		if (n === "MMM_OMHG_DATA") { this.error = null; this.dataModel = p.data; this.updateDom(); }
		if (n === "MMM_OMHG_ERROR") { this.error = p.error; this.updateDom(); }
	},

	getDom() {
		const w = document.createElement("div");
		w.className = "om-hourly-grid";
		if (this.error) { w.innerHTML = `<div class="dimmed small">${this.error}</div>`; return w; }
		if (!this.dataModel) { w.innerHTML = `<div class="dimmed small">Loading…</div>`; return w; }
		const { columns, rows } = this.build(this.dataModel);
		w.appendChild(this.render(columns, rows, this.dataModel.sun));
		return w;
	},

	build(api) {
		const tempUnit = this.config.units === "imperial" ? "°F" : "°C";
		const windUnit = this.config.units === "imperial" ? "mph" : "km/h";

		const cols = api.hours.slice(0, this.config.hoursToShow).map((h, idx) => ({
			hour: (idx === 0 || h.isNow) ? "Now" : this.hour(h.t),
			icon: `<i class="${this.icon(h)}"></i>`,
			temp: h.temp != null ? `${Math.round(h.temp)}°` : "—",
			rp: h.pProb != null ? `${Math.round(h.pProb)}%` : "—",
			rm: h.pAmt != null ? h.pAmt.toFixed(1) : "—",
			w: h.wSpd != null ? `${this.windArrow(h.wDir)} ${Math.round(h.wSpd)}` : "—",
			uv: h.uv != null ? Math.round(h.uv) : "—"
		}));

		const rows = [
			{ l:"", h:true, v:c=>c.icon },
			{ l:`Temp (${tempUnit})`, v:c=>c.temp }
		];

		if (this.config.showRain) {
			rows.push({ l:"Rain %", v:c=>c.rp });
			rows.push({ l:this.config.units==="imperial"?"Rain (in)":"Rain (mm)", v:c=>c.rm });
		}
		if (this.config.showWind) rows.push({ l:`Wind (${windUnit})`, v:c=>c.w });
		if (this.config.showUv) rows.push({ l:"UV Index", v:c=>c.uv });

		return { columns: cols, rows };
	},

	render(cols, rows, sun) {
		const wrap = document.createElement("div");
		wrap.className = "om-wrap";

		const g = document.createElement("div");
		g.className = `om-grid ${this.config.compact ? "om-compact" : ""}`;
		g.style.setProperty("--om-cols", cols.length);
		g.style.setProperty("--om-label-width", this.config.labelWidth);
		g.style.setProperty("--om-col-min", this.config.columnMinWidth);
		g.style.setProperty("--om-icon-size", this.config.iconSize);

		g.appendChild(this.cell("", "om-cell om-label"));
		cols.forEach(c => g.appendChild(this.cell(c.hour, "om-cell")));

		rows.forEach(r => {
			g.appendChild(this.cell(r.l, "om-cell om-label"));
			cols.forEach(c => g.appendChild(this.cell(r.v(c), "om-cell", r.h)));
		});

		wrap.appendChild(g);
		if (sun) wrap.appendChild(this.renderSunTable(sun));
		return wrap;
	},

	renderSunTable(sun) {
		const box = document.createElement("div");
		box.className = "om-sun";

		const t = document.createElement("table");
		t.className = "om-sun-table";

		const addRow = (l, v, cls) => {
			const tr = document.createElement("tr");
			if (cls) tr.className = cls;
			const td1 = document.createElement("td"); td1.textContent = l;
			const td2 = document.createElement("td"); td2.textContent = v;
			tr.appendChild(td1); tr.appendChild(td2);
			t.appendChild(tr);
		};

		const trTitle = document.createElement("tr");
		trTitle.className = "om-sun-title";
		const tdTitle = document.createElement("td");
		tdTitle.colSpan = 2;
		tdTitle.textContent = "Sunrise & Sunset";
		trTitle.appendChild(tdTitle);
		t.appendChild(trTitle);

		const trBlank = document.createElement("tr");
		trBlank.className = "om-sun-gap";
		const tdBlank = document.createElement("td");
		tdBlank.colSpan = 2;
		tdBlank.innerHTML = "&nbsp;";
		trBlank.appendChild(tdBlank);
		t.appendChild(trBlank);

		addRow("Dawn", this.time(sun.dawn));
		addRow("Sunrise", this.time(sun.sunrise));
		addRow("Sunset", this.time(sun.sunset));
		addRow("Dusk", this.time(sun.dusk));

		box.appendChild(t);
		return box;
	},

	cell(v, cls, h=false) {
		const d=document.createElement("div"); d.className=cls;
		h ? d.innerHTML=v : d.textContent=v;
		return d;
	},

	hour(t) {
		const h=new Date(t).getHours();
		return this.config.timeFormat===12?`${(h%12)||12}${h<12?"am":"pm"}`:`${String(h).padStart(2,"0")}:00`;
	},

	time(t) {
		if (t == null) return "—";
		const d = new Date(t);
		const h = d.getHours();
		const m = String(d.getMinutes()).padStart(2, "0");
		if (this.config.timeFormat === 12) {
			const hh = (h % 12) || 12;
			return `${hh}:${m}${h < 12 ? "am" : "pm"}`;
		}
		return `${String(h).padStart(2, "0")}:${m}`;
	},

	// Convert meteorological direction (where wind comes FROM) -> where it GOES TO
	windArrow(degFrom) {
		if (degFrom == null) return "•";
		const degTo = (degFrom + 180) % 360;
		const arrows = ["↑","↗","→","↘","↓","↙","←","↖"];
		return arrows[Math.round(degTo / 45) % 8];
	},

	// FA5 Free: Regular (outline) set is limited. Prefer outline where available, fall back to Solid.
	icon(h) {
		const day = this.config.dayNightIcons ? !!h.isDay : true;
		const mm = Number(h.pAmt || 0);
		const c = Number(h.code);

		if (c === 0) return day ? "far fa-sun" : "far fa-moon";
		if (c <= 2) return day ? "fas fa-cloud-sun" : "fas fa-cloud-moon";
		if (c === 3) return "far fa-cloud";
		if (c >= 45 && c <= 48) return "fas fa-smog";

		if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) {
			if (mm < 1) return day ? "fas fa-cloud-sun-rain" : "fas fa-cloud-moon-rain";
			if (mm < 5) return "fas fa-cloud-rain";
			return "fas fa-cloud-showers-heavy";
		}

		if ((c >= 71 && c <= 77) || c >= 85) return "far fa-snowflake";
		if (c >= 95) return "fas fa-bolt";
		return "far fa-cloud";
	}
});
