const places = {
  "new-york": { name: "New York, US", lat: 40.7128, lon: -74.006 },
  london: { name: "London, UK", lat: 51.5072, lon: -0.1276 },
  tokyo: { name: "Tokyo, Japan", lat: 35.6762, lon: 139.6503 },
  sydney: { name: "Sydney, Australia", lat: -33.8688, lon: 151.2093 },
  reykjavik: { name: "Reykjavík, Iceland", lat: 64.1466, lon: -21.9426 }
};
let data; let activePlace = places["new-york"];
let airData; let selectedDayIndex = 0; let weatherRequestId = 0; let locationRequestId = 0;
let suggestionTimer;
let suggestionResults = [];
const $ = (id) => document.getElementById(id);
const weatherCodes = {
  0: ["Clear skies", "☀", "clear"], 1: ["Mostly clear", "◐", "clear"], 2: ["Partly cloudy", "◒", "cloud"], 3: ["Overcast", "☁", "cloud"],
  45: ["Misty", "〰", "cloud"], 48: ["Freezing mist", "〰", "cloud"], 51: ["Light drizzle", "☂", "rain"], 53: ["Drizzle", "☂", "rain"], 55: ["Heavy drizzle", "☂", "rain"],
  61: ["Light rain", "☂", "rain"], 63: ["Rain", "☂", "rain"], 65: ["Heavy rain", "☂", "rain"], 71: ["Light snow", "❄", "snow"], 73: ["Snow", "❄", "snow"], 75: ["Heavy snow", "❄", "snow"],
  80: ["Rain showers", "☂", "rain"], 81: ["Rain showers", "☂", "rain"], 82: ["Heavy showers", "☂", "rain"], 95: ["Thunderstorms", "ϟ", "rain"], 96: ["Thunderstorms", "ϟ", "rain"], 99: ["Thunderstorms", "ϟ", "rain"]
};
function codeInfo(code) { return weatherCodes[code] || ["Changing skies", "◌", "cloud"]; }
function celsius(c) { return Math.round(c); }
function fahrenheit(c) { return Math.round((c * 9) / 5 + 32); }
function tempPair(c) { return `${celsius(c)}°C / ${fahrenheit(c)}°F`; }
function time(value, options = {}) { return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: options.minute ? "2-digit" : undefined, hour12: true }); }
function day(value, index) { return index === 0 ? "Today" : new Date(`${value}T12:00:00Z`).toLocaleDateString("en", { weekday: "short", timeZone: "UTC" }); }
function dayDate(value) { return new Date(`${value}T12:00:00Z`).toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }); }
function hourLabel(value) {
  const hour = Number(value.split("T")[1].slice(0, 2));
  return `${hour % 12 || 12} ${hour >= 12 ? "PM" : "AM"}`;
}
function setText(id, value) { $(id).textContent = value; }
async function loadWeather(place) {
  const requestId = ++weatherRequestId;
  document.body.classList.add("loading");
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability,uv_index,visibility&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,uv_index_max&timezone=auto&forecast_days=7`;
    const airUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.lat}&longitude=${place.lon}&current=us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto`;
    const [response, airResponse] = await Promise.all([fetch(url), fetch(airUrl)]);
    if (!response.ok) throw new Error("Forecast unavailable");
    const forecast = await response.json();
    const airQuality = airResponse.ok ? await airResponse.json() : null;
    if (requestId !== weatherRequestId) return;
    data = forecast; airData = airQuality; activePlace = place; selectedDayIndex = 0;
    render(place);
  } catch (error) {
    if (requestId === weatherRequestId) showToast("Could not load forecast. Try again in a moment.");
  } finally {
    if (requestId === weatherRequestId) document.body.classList.remove("loading");
  }
}
function render(place) {
  const current = data.current, info = codeInfo(current.weather_code);
  const temperatureClass = current.temperature_2m >= 30 ? "is-hot" : current.temperature_2m <= 8 ? "is-cold" : "is-mild";
  document.body.classList.remove("is-rain", "is-cloud", "is-snow", "is-clear", "is-hot", "is-cold", "is-mild", "is-day", "is-night");
  document.body.classList.add(`is-${info[2]}`, temperatureClass);
  updateGreeting(data.timezone);
  renderCurrentSky();
  setText("hero-location", place.name); setText("current-temp", celsius(current.temperature_2m)); setText("current-temp-alt", `${fahrenheit(current.temperature_2m)}°F`); setText("feels-like", tempPair(current.apparent_temperature));
  setText("condition", info[0]); setText("high-temp", tempPair(data.daily.temperature_2m_max[0])); setText("low-temp", tempPair(data.daily.temperature_2m_min[0]));
  setText("wind", `${Math.round(current.wind_speed_10m)} km/h`); setText("humidity", `${current.relative_humidity_2m}%`); setText("uv", data.hourly.uv_index[0].toFixed(1)); setText("visibility", `${Math.round(data.hourly.visibility[0] / 1000)} km`);
  const aqi = airData?.current?.us_aqi;
  setText("aqi", aqi == null ? "Unavailable" : `${Math.round(aqi)} · ${aqiLabel(aqi)}`);
  setText("sunset", time(data.daily.sunset[0], { minute: true })); setText("updated", `Updated ${time(new Date(), { minute: true })}`); setText("coordinates", `${place.lat.toFixed(2)}° ${place.lat > 0 ? "N" : "S"}  ·  ${Math.abs(place.lon).toFixed(2)}° ${place.lon > 0 ? "E" : "W"}`);
  const selectedSkyCode = selectedDayIndex === 0 ? current.weather_code : data.daily.weather_code[selectedDayIndex];
  renderSunCycle(data.timezone, data.daily.sunrise[selectedDayIndex], data.daily.sunset[selectedDayIndex], codeInfo(selectedSkyCode)[2], selectedDayIndex === 0);
  const comfort = Math.max(22, Math.min(96, 100 - Math.abs(current.apparent_temperature - 20) * 2 - current.relative_humidity / 7));
  $("comfort-bar").style.width = `${comfort}%`; setText("comfort-label", comfort > 72 ? "Very comfortable" : comfort > 48 ? "Moderate" : "A little brisk");
  renderGuidance(current, info, aqi, selectedDayIndex);
  renderHourly(selectedDayIndex); renderDaily();
}
function clockParts(timeValue, timezone) {
  const clock = timeValue.split("T")[1] || timeValue;
  const [hour, minute, second = "0"] = clock.split(":").map(Number);
  return hour * 60 + minute + second / 60;
}
function localMinutes(timezone) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  return Number(parts.find((part) => part.type === "hour").value) * 60 + Number(parts.find((part) => part.type === "minute").value);
}
function displayClock(value, hour12) {
  const clock = value.split("T")[1] || value;
  const [rawHour, minute] = clock.split(":").map(Number);
  const hour = hour12 ? (rawHour % 12 || 12) : String(rawHour).padStart(2, "0");
  return hour12 ? `${hour}:${String(minute).padStart(2, "0")} ${rawHour >= 12 ? "PM" : "AM"}` : `${hour}:${String(minute).padStart(2, "0")}`;
}
function weatherSymbol(code, isDay, date) {
  const info = codeInfo(code);
  if (info[2] === "clear") {
    if (isDay) return code === 0 ? "☀" : "🌤";
    return moonPhase(date).symbol;
  }
  if (info[2] === "cloud" && code === 2 && !isDay) return moonPhase(date).symbol;
  return info[1];
}
function setWeatherSymbol(element, code, isDay, date) {
  element.textContent = weatherSymbol(code, isDay, date);
  element.classList.toggle("weather-moon-cloudy", !isDay && code === 2);
}
function renderCurrentSky() {
  if (!data) return;
  const date = data.daily.time[0];
  const sunrise = clockParts(data.daily.sunrise[0], data.timezone);
  const sunset = clockParts(data.daily.sunset[0], data.timezone);
  const now = localMinutes(data.timezone);
  const isDay = now >= sunrise && now < sunset;
  const code = data.current.weather_code;
  document.body.classList.toggle("is-day", isDay);
  document.body.classList.toggle("is-night", !isDay);
  setWeatherSymbol($("hero-symbol"), code, isDay, date);
}
function renderSunCycle(timezone, sunrise, sunset, condition, isToday) {
  const sunriseMinutes = clockParts(`${sunrise}:00`, timezone);
  const sunsetMinutes = clockParts(`${sunset}:00`, timezone);
  const now = localMinutes(timezone);
  const isDay = now >= sunriseMinutes && now < sunsetMinutes;
  const daylightDuration = sunsetMinutes - sunriseMinutes;
  let progress = 0.5;
  if (isToday && daylightDuration > 0) {
    if (isDay) {
      progress = (now - sunriseMinutes) / daylightDuration;
    } else {
      const nightDuration = 1440 - daylightDuration;
      const elapsedNight = now >= sunsetMinutes ? now - sunsetMinutes : now + 1440 - sunsetMinutes;
      progress = 1 - elapsedNight / nightDuration;
    }
  }
  progress = Math.max(0, Math.min(1, progress));
  const x = 24 + 312 * progress;
  const y = 94 - 224 * progress * (1 - progress);
  const celestial = $("orbit-sun");
  celestial.style.left = `${(x / 360) * 100}%`;
  celestial.style.top = `${(y / 112) * 100}%`;
  const phase = moonPhase(sunrise.split("T")[0]);
  const showingMoon = isToday && !isDay;
  const selectedCode = selectedDayIndex === 0 ? data.current.weather_code : data.daily.weather_code[selectedDayIndex];
  celestial.textContent = showingMoon ? weatherSymbol(selectedCode, false, sunrise.split("T")[0]) : "☼";
  celestial.classList.toggle("orbit-moon", showingMoon);
  celestial.classList.toggle("orbit-moon-cloudy", showingMoon && selectedCode === 2);
  celestial.setAttribute("aria-label", showingMoon ? `${phase.label}${selectedCode === 2 ? ", partly cloudy" : ""}` : "Sun");
  $("arc-progress").style.strokeDashoffset = `${isDay ? 245 * (1 - progress) : 245}`;
  setText("daylight-status", !isToday ? "Daylight preview" : isDay ? "Daylight now" : `Night · ${phase.label}`);
  setText("sunrise", displayClock(sunrise, true)); setText("sunset-cycle", displayClock(sunset, true));
  setText("sunrise-24", displayClock(sunrise, false)); setText("sunset-24", displayClock(sunset, false));
  const particles = $("weather-particles");
  particles.className = `weather-particles particles-${condition}`;
  particles.innerHTML = condition === "rain" ? "········" : condition === "snow" ? "✦ · ✧ · ✦" : condition === "cloud" ? "•••" : "";
}
function moonPhase(date) {
  const synodicMonth = 29.530588853;
  const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14);
  const daysSinceNewMoon = (Date.parse(`${date}T12:00:00Z`) - knownNewMoon) / 86400000;
  const phase = ((daysSinceNewMoon % synodicMonth) + synodicMonth) % synodicMonth / synodicMonth;
  const symbols = ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"];
  const labels = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  const index = Math.round(phase * 8) % 8;
  return { symbol: symbols[index], label: labels[index] };
}
function aqiBand(value) {
  if (value == null || !Number.isFinite(value)) return "unavailable";
  if (value <= 50) return "good";
  if (value <= 100) return "moderate";
  if (value <= 150) return "sensitive";
  if (value <= 200) return "unhealthy";
  if (value <= 300) return "very-unhealthy";
  return "hazardous";
}
function aqiLabel(value) {
  return { good: "Good", moderate: "Moderate", sensitive: "Sensitive groups", unhealthy: "Unhealthy", "very-unhealthy": "Very unhealthy", hazardous: "Hazardous", unavailable: "Unavailable" }[aqiBand(value)];
}
function updateGreeting(timezone) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: timezone || undefined }).format(new Date()));
  setText("greeting-name", "explorer");
  document.querySelector(".location-row h1").firstChild.textContent = hour < 12 ? "Good morning, " : hour < 18 ? "Good afternoon, " : "Good evening, ";
}
function renderGuidance(current, info, aqi, dayIndex) {
  const selectedDay = data.daily;
  const date = selectedDay.time[dayIndex];
  const high = selectedDay.temperature_2m_max[dayIndex], low = selectedDay.temperature_2m_min[dayIndex];
  const hourlyForDay = data.hourly.time.map((value, index) => value.startsWith(date) ? index : -1).filter((index) => index >= 0);
  const hourlyRainChance = hourlyForDay.map((index) => data.hourly.precipitation_probability[index] ?? 0);
  const rainChance = selectedDay.precipitation_probability_max?.[dayIndex] ?? Math.max(...hourlyRainChance, 0);
  const rainTotal = selectedDay.precipitation_sum?.[dayIndex] ?? 0;
  const snowTotal = selectedDay.snowfall_sum?.[dayIndex] ?? 0;
  const wind = selectedDay.wind_speed_10m_max?.[dayIndex] ?? current.wind_speed_10m;
  const uv = selectedDay.uv_index_max?.[dayIndex] ?? Math.max(...hourlyForDay.map((index) => data.hourly.uv_index[index] ?? 0), 0);
  const dayAqi = dayIndex === 0 ? aqi : null;
  const tips = [];
  const summary = [];
  const addTip = (icon, title, detail, tone = "neutral") => tips.push({ icon, title, detail, tone });

  if (rainChance >= 30 || rainTotal >= 1 || info[2] === "rain") {
    summary.push(rainChance >= 60 ? `Rain is likely (${Math.round(rainChance)}% chance)` : `Showers possible (${Math.round(rainChance)}% chance)`);
    addTip("☂", "Rain gear", rainChance >= 60 ? "Bring an umbrella or waterproof layer; allow extra time for wet roads." : "Keep a compact umbrella handy in case showers develop.", "rain");
  } else {
    summary.push("Mostly dry");
  }
  if (snowTotal >= 0.1 || info[2] === "snow") {
    summary.push("Snow expected");
    addTip("❄", "Snow & ice", "Wear warm layers and shoes with good grip; watch for slippery paths.", "cold");
  }
  if (wind >= 25) {
    summary.push(`Breezy, gusts up to ${Math.round(wind)} km/h`);
    addTip("≋", wind >= 40 ? "Strong winds" : "Windy periods", wind >= 40 ? "Secure loose outdoor items and take care near trees or exposed areas." : "A wind-resistant layer may make time outdoors more comfortable.", "wind");
  }
  if (high >= 30 || uv >= 3) {
    summary.push(uv >= 6 ? `High UV (${uv.toFixed(1)})` : `UV ${uv.toFixed(1)}`);
    addTip("☀", "Sun protection", uv >= 6 ? "Use SPF 30+ sunscreen, seek shade around midday, and reapply as directed." : "Consider sunscreen and sunglasses during extended time outdoors.", "sun");
  }
  if (high >= 35) addTip("♨", "Hot afternoon", "Drink water and avoid strenuous activity during the hottest hours.", "heat");
  if (low <= 0) addTip("🧣", "Freezing temperatures", "Dress in warm layers; check for icy surfaces early and late in the day.", "cold");
  else if (low <= 8 && high < 18) addTip("🧥", "Cool start", "Bring an extra layer for the cooler morning and evening.", "cold");
  if (dayAqi != null && dayAqi > 100) {
    const category = dayAqi > 200 ? "Very unhealthy air" : dayAqi > 150 ? "Unhealthy air" : "Sensitive groups";
    summary.push(`${category} (AQI ${Math.round(dayAqi)})`);
    addTip("◉", "Air quality", dayAqi > 150 ? "Reduce prolonged outdoor exertion; sensitive people should spend less time outside." : "People with asthma or other sensitivities may want to limit strenuous outdoor activity.", "air");
  }
  if (hourlyForDay.some((index) => (data.hourly.visibility?.[index] ?? 10000) < 5000)) addTip("◌", "Low visibility", "Take extra care while driving and allow more time for your trip.", "visibility");

  if (!summary.length) summary.push(`${info[0]} through the day`);
  if (!tips.length) addTip("✦", "Good conditions outdoors", "No major weather precautions are indicated. Check back if your plans are later in the day.", "good");

  const headline = info[2] === "rain" || rainChance >= 60 ? "Plan for wet weather today." :
    snowTotal >= 0.1 || info[2] === "snow" ? "Winter conditions need a little extra care." :
    wind >= 40 ? "Strong winds may affect outdoor plans." :
    high >= 35 ? "Take it easy during the hottest part of the day." :
    dayAqi != null && dayAqi > 150 ? "Air quality may affect time outdoors." :
    high >= 30 ? "A warm, bright day is ahead." :
    "Here’s what to expect and how to prepare.";

  setText("guidance-title", dayIndex === 0 ? "Today's guidance" : `${day(date, dayIndex)}'s guidance`);
  setText("insight", headline);
  setText("guidance-date", dayDate(date));
  const aqiClass = `aqi-${aqiBand(aqi)}`;
  $("guidance-card").className = `guidance-card ${aqiClass}`;
  $("guidance-summary").innerHTML = `
    <div class="brief-stat"><span>Conditions</span><strong>${info[0]}</strong></div>
    <div class="brief-stat"><span>High / low</span><strong>${celsius(high)}°C / ${fahrenheit(high)}°F · ${celsius(low)}°C / ${fahrenheit(low)}°F</strong></div>
    <div class="brief-stat"><span>Rain chance</span><strong>${Math.round(rainChance)}%</strong></div>
    <div class="brief-stat"><span>Peak wind</span><strong>${Math.round(wind)} km/h</strong></div>
    <div class="brief-stat aqi-stat"><span>Current US AQI</span><strong>${aqi == null ? "Unavailable" : `${Math.round(aqi)} · ${aqiLabel(aqi)}`}</strong></div>`;
  $("suggestion-list").innerHTML = tips.map(({ icon, title, detail, tone }) =>
    `<article class="suggestion suggestion-${tone}"><span class="suggestion-icon">${icon}</span><div><h3>${title}</h3><p>${detail}</p></div></article>`
  ).join("");
}
function renderHourly(dayIndex) {
  const date = data.daily.time[dayIndex];
  const indexes = data.hourly.time.map((value, index) => value.startsWith(date) ? index : -1).filter((index) => index >= 0);
  const currentHour = Math.floor(localMinutes(data.timezone) / 60);
  setText("hourly-title", `${dayIndex === 0 ? "Today's" : `${day(date, dayIndex)}'s`} hourly forecast`);
  $("hourly-list").innerHTML = indexes.map((index) => {
    const code = data.hourly.weather_code[index];
    const hour = Number(data.hourly.time[index].split("T")[1].slice(0, 2));
    const sunrise = clockParts(data.daily.sunrise[dayIndex], data.timezone);
    const sunset = clockParts(data.daily.sunset[dayIndex], data.timezone);
    const isDay = clockParts(data.hourly.time[index], data.timezone) >= sunrise && clockParts(data.hourly.time[index], data.timezone) < sunset;
    const isCurrent = dayIndex === 0 && hour === currentHour;
    const icon = weatherSymbol(code, isDay, data.hourly.time[index].split("T")[0]);
    return `<div class="hour-item ${isCurrent ? "current" : ""}"><span class="hour-time">${isCurrent ? "Now" : hourLabel(data.hourly.time[index])}</span><span class="hour-icon ${!isDay && code === 2 ? "weather-moon-cloudy" : ""}">${icon}</span><span class="hour-temp">${tempPair(data.hourly.temperature_2m[index])}</span></div>`;
  }).join("");
}
function renderDaily() {
  $("daily-list").innerHTML = data.daily.time.map((t, i) => {
    const info = codeInfo(data.daily.weather_code[i]);
    return `<button class="daily-item ${i === selectedDayIndex ? "selected" : ""}" type="button" data-day-index="${i}" aria-pressed="${i === selectedDayIndex}"><span class="day">${day(t, i)}</span><span class="daily-icon">${info[1]}</span><span class="temps">${tempPair(data.daily.temperature_2m_max[i])}<span>${tempPair(data.daily.temperature_2m_min[i])}</span></span></button>`;
  }).join("");
}
function selectForecastDay(index) {
  if (!data || index < 0 || index >= data.daily.time.length) return;
  selectedDayIndex = index;
  renderDaily();
  renderHourly(index);
  renderGuidance(data.current, codeInfo(data.daily.weather_code[index]), airData?.current?.us_aqi, index);
  const selectedSkyCode = index === 0 ? data.current.weather_code : data.daily.weather_code[index];
  renderSunCycle(data.timezone, data.daily.sunrise[index], data.daily.sunset[index], codeInfo(selectedSkyCode)[2], index === 0);
  $("guidance-card").scrollIntoView({ behavior: "smooth", block: "start" });
}
function showToast(message) { const toast = $("toast"); toast.textContent = message; toast.classList.add("show"); setTimeout(() => toast.classList.remove("show"), 3500); }
$("location-search").value = places["new-york"].name;
function formatLocation(result) {
  const locality = result.name || result.name?.trim() || "Unnamed location";
  const area = [result.admin2, result.admin1].filter((value, index, values) => value && values.indexOf(value) === index);
  const region = [...area, result.country_code || result.country].filter(Boolean).join(", ");
  return { name: locality, label: region ? `${locality}, ${region}` : locality, lat: result.latitude, lon: result.longitude };
}
function renderLocationSuggestions(results) {
  const suggestions = $("location-suggestions");
  suggestionResults = results.map(formatLocation);
  if (!suggestionResults.length) {
    suggestions.innerHTML = '<div class="location-suggestion-loading">No places found. Try a nearby town or district.</div>';
  } else {
    suggestions.innerHTML = suggestionResults.map((place, index) => `<button class="location-suggestion" type="button" role="option" data-index="${index}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10.2c0 5.2-8 11.3-8 11.3S4 15.4 4 10.2a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg><span><strong>${place.name}</strong><small>${place.label.replace(`${place.name}, `, "")} · ${place.lat.toFixed(3)}°, ${place.lon.toFixed(3)}°</small></span></button>`).join("");
  }
  suggestions.classList.add("is-open"); $("location-search").setAttribute("aria-expanded", "true");
}
async function fetchLocationSuggestions(query) {
  const suggestions = $("location-suggestions");
  if (query.length < 2) {
    suggestions.classList.remove("is-open"); $("location-search").setAttribute("aria-expanded", "false"); return;
  }
  suggestions.innerHTML = '<div class="location-suggestion-loading">Finding precise places…</div>';
  suggestions.classList.add("is-open");
  try {
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=10&language=en&format=json`);
    const result = await response.json();
    if ($("location-search").value.trim() === query) renderLocationSuggestions(result.results || []);
  } catch (error) {
    suggestions.innerHTML = '<div class="location-suggestion-loading">Search is temporarily unavailable.</div>';
  }
}
function selectLocation(place) {
  locationRequestId++;
  $("location-search").value = place.label;
  $("location-suggestions").classList.remove("is-open");
  $("location-search").setAttribute("aria-expanded", "false");
  loadWeather(place);
}
async function searchLocation() {
  locationRequestId++;
  const query = $("location-search").value.trim();
  if (query.length < 2) return showToast("Enter a city or place name first.");
  document.body.classList.add("loading");
  try {
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=10&language=en&format=json`);
    const result = await response.json();
    if (!result.results?.length) throw new Error("Location not found");
    selectLocation(formatLocation(result.results[0]));
  } catch (error) { showToast("Location not found. Try a nearby city or region."); }
  finally { document.body.classList.remove("loading"); }
}
$("location-search").addEventListener("input", () => {
  locationRequestId++;
  clearTimeout(suggestionTimer);
  suggestionTimer = setTimeout(() => fetchLocationSuggestions($("location-search").value.trim()), 300);
});
$("location-suggestions").addEventListener("click", (event) => {
  const button = event.target.closest(".location-suggestion[data-index]");
  if (button) selectLocation(suggestionResults[Number(button.dataset.index)]);
});
$("search-location-button").addEventListener("click", searchLocation);
$("location-search").addEventListener("keydown", (event) => { if (event.key === "Enter") searchLocation(); });
$("location-search").addEventListener("keydown", (event) => {
  if (event.key === "Escape") { $("location-suggestions").classList.remove("is-open"); $("location-search").setAttribute("aria-expanded", "false"); }
});
$("daily-list").addEventListener("click", (event) => {
  const dayButton = event.target.closest(".daily-item[data-day-index]");
  if (dayButton) selectForecastDay(Number(dayButton.dataset.dayIndex));
});
function requestDeviceLocation() {
  const requestId = ++locationRequestId;
  if (!navigator.geolocation) {
    showToast("Location access isn't available here. Showing New York; you can search for another place.");
    return;
  }
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (requestId !== locationRequestId) return;
    const place = { name: "Your location", label: `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`, lat: coords.latitude, lon: coords.longitude };
    $("location-search").value = place.label;
    loadWeather(place);
  }, () => {
    if (requestId === locationRequestId) showToast("Location permission wasn't available. Showing New York; you can search or try Use my location.");
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}
$("locate-button").addEventListener("click", requestDeviceLocation);
document.addEventListener("click", (event) => {
  if (!$("location-search").contains(event.target) && !$("location-suggestions").contains(event.target)) {
    $("location-suggestions").classList.remove("is-open"); $("location-search").setAttribute("aria-expanded", "false");
  }
});
$("refresh-button").addEventListener("click", () => loadWeather(activePlace));
loadWeather(activePlace);
requestDeviceLocation();
setInterval(() => {
  updateGreeting(data?.timezone);
  if (data) {
    renderCurrentSky();
    const selectedSkyCode = selectedDayIndex === 0 ? data.current.weather_code : data.daily.weather_code[selectedDayIndex];
    renderSunCycle(data.timezone, data.daily.sunrise[selectedDayIndex], data.daily.sunset[selectedDayIndex], codeInfo(selectedSkyCode)[2], selectedDayIndex === 0);
  }
}, 60000);
