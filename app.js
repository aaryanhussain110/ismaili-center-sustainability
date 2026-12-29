const numericIds = ["duration", "attendees", "vehicles", "miles", "electricity", "gas", "landfill", "recycling", "compost", "plates", "cups", "cutlery", "bottles", "ordered", "served", "foodPrepWaste", "foodUnservedWaste", "foodPlateWaste"];
const qualityIds = ["travelQuality", "energyQuality", "wasteQuality", "singleUseQuality", "foodQuality"];
const qualityAreas = {travelQuality:"travel", energyQuality:"energy", wasteQuality:"material waste", singleUseQuality:"single-use items", foodQuality:"food and food waste"};
const sample = {duration:5, attendees:500, vehicles:220, miles:16, electricity:750, gas:20, landfill:300, recycling:250, compost:150, plates:520, cups:610, cutlery:500, bottles:120, ordered:550, served:500, foodPrepWaste:22, foodUnservedWaste:38, foodPlateWaste:45};
const blank = Object.fromEntries(numericIds.map(id => [id, ""]));
const factors = {vehicleMile:0.400, electricityKwh:0.334, gasTherm:5.3};
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
const storageKey = "ich-event-sustainability-records-v1";

const read = id => Math.max(0, Number(document.getElementById(id).value) || 0);
const fmt = value => Math.round(value).toLocaleString("en-US");
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"})[character]);
const isRecorded = value => value && value !== "not-recorded";

function currentQuality() {
  return Object.fromEntries(qualityIds.map(id => [id, document.getElementById(id).value]));
}

function metricsFor(data, quality = {}) {
  const attendees = Math.max(1, Number(data.attendees) || 0);
  const travel = !isRecorded(quality.travelQuality) ? 0 : (Number(data.vehicles) || 0) * (Number(data.miles) || 0) * factors.vehicleMile;
  const electricity = !isRecorded(quality.energyQuality) ? 0 : (Number(data.electricity) || 0) * factors.electricityKwh;
  const gas = !isRecorded(quality.energyQuality) ? 0 : (Number(data.gas) || 0) * factors.gasTherm;
  const total = travel + electricity + gas;
  const wasteTotal = (Number(data.landfill) || 0) + (Number(data.recycling) || 0) + (Number(data.compost) || 0);
  const foodWaste = (Number(data.foodPrepWaste) || 0) + (Number(data.foodUnservedWaste) || 0) + (Number(data.foodPlateWaste) || 0);
  const singleUse = (Number(data.plates) || 0) + (Number(data.cups) || 0) + (Number(data.cutlery) || 0) + (Number(data.bottles) || 0);
  const ordered = Number(data.ordered) || 0;
  const served = Number(data.served) || 0;
  return {
    travel, electricity, gas, total, perAttendee: total / attendees,
    wasteTotal, wastePerAttendee: wasteTotal / attendees,
    diversion: wasteTotal ? (((Number(data.recycling) || 0) + (Number(data.compost) || 0)) / wasteTotal) * 100 : 0,
    foodWaste, foodWastePerAttendee: foodWaste / attendees,
    mealSurplus: ordered ? Math.max(0, (ordered - served) / ordered) * 100 : 0,
    singleUse, singleUsePerAttendee: singleUse / attendees,
    completeness: qualityIds.filter(id => isRecorded(quality[id])).length,
    carbonRecorded: isRecorded(quality.travelQuality) || isRecorded(quality.energyQuality),
    carbonComplete: isRecorded(quality.travelQuality) && isRecorded(quality.energyQuality)
  };
}

function inferQuality(data) {
  return {
    travelQuality: (data.vehicles || data.miles) ? "estimated" : "not-recorded",
    energyQuality: (data.electricity || data.gas) ? "estimated" : "not-recorded",
    wasteQuality: (data.landfill || data.recycling || data.compost) ? "estimated" : "not-recorded",
    singleUseQuality: (data.plates || data.cups || data.cutlery || data.bottles) ? "estimated" : "not-recorded",
    foodQuality: (data.ordered || data.served || data.foodPrepWaste || data.foodUnservedWaste || data.foodPlateWaste) ? "estimated" : "not-recorded"
  };
}

function normalizeRecord(record) {
  const data = Object.fromEntries(numericIds.map(id => [id, Math.max(0, Number(record?.data?.[id]) || 0)]));
  const quality = {...inferQuality(data), ...(record.quality || {})};
  return {id:record.id, savedAt:record.savedAt, name:record.name || "Untitled event", date:record.date || "", stage:"Post-event actual", eventType:record.eventType || "Other", actionsTested:record.actionsTested || "", data, quality, metrics:metricsFor(data, quality)};
}

function storedEvents() {
  try {
    const records = JSON.parse(localStorage.getItem(storageKey)) || [];
    return Array.isArray(records) ? records.map(normalizeRecord) : [];
  } catch { return []; }
}

function writeEvents(records) { localStorage.setItem(storageKey, JSON.stringify(records)); }

function recommendations(data, metrics, quality) {
  const items = [];
  const missing = qualityIds.filter(id => !isRecorded(quality[id])).map(id => qualityAreas[id]);
  if (missing.length) items.push({title:"What could we collect next time?", body:`We still need figures for ${missing.join(", ")}. Ask one volunteer to take a count or check with facilities before cleanup.`});

  if (!isRecorded(quality.wasteQuality)) items.push({title:"Start by weighing the waste streams", body:"Keep landfill, recycling, and compost separate. Use a small platform or luggage scale, record bag weights after service, and note obvious contamination."});
  else if (metrics.diversion < 70) items.push({title:"Make sorting easier at the point of disposal", body:`About ${Math.round(metrics.diversion)}% of recorded material avoided landfill. Place all streams together, add picture-based signs, and assign a volunteer during the busiest meal period.`});
  else items.push({title:"Check the bins before pickup", body:`About ${Math.round(metrics.diversion)}% of recorded material avoided landfill. Check contamination before reporting the result and document which signs and serviceware worked.`});

  if (!isRecorded(quality.singleUseQuality)) items.push({title:"Count what is purchased for one-time use", body:"Ask the caterer or purchaser for counts of plates, cups, cutlery sets, and bottles. Purchase counts are often easier to obtain than counting discarded pieces."});
  else if (metrics.singleUsePerAttendee > 1) items.push({title:"Reduce the easiest disposable category first", body:`This event used about ${metrics.singleUsePerAttendee.toFixed(1)} tracked single-use items per attendee. Test water pitchers or refill stations, bulk condiments, and reusable or rented serviceware where logistics allow.`});

  if (!isRecorded(quality.foodQuality)) items.push({title:"Separate food waste by cause", body:"Weigh kitchen preparation scraps, unserved food, and plate waste separately. The largest category will show whether to change purchasing, portions, or service."});
  else if (metrics.foodWastePerAttendee > 0.25 || metrics.mealSurplus > 5) items.push({title:"Tighten food planning before the next event", body:`Recorded food waste was ${metrics.foodWastePerAttendee.toFixed(2)} lb per attendee. Use confirmed RSVPs, a documented catering buffer, smaller first portions, and the Center’s procedures for leftover meals.`});

  const sources = [{key:"travel",value:metrics.travel},{key:"electricity",value:metrics.electricity},{key:"gas",value:metrics.gas}].sort((a,b) => b.value-a.value);
  if (metrics.carbonRecorded && sources[0].value > 0) {
    if (sources[0].key === "travel" && data.vehicles > 0) {
      const occupancy = data.attendees / data.vehicles;
      items.push({title:"Improve shared travel information", body:`The current record implies ${occupancy.toFixed(1)} attendees per arriving vehicle. Add carpool matching to registration, identify shared-ride pickup points, and count vehicles at entry.`});
    } else if (sources[0].key === "electricity") items.push({title:"Check when the rooms are in use", body:"Record meters from setup through teardown and ask facilities to align occupied zones and HVAC schedules with the rooms actually used."});
    else items.push({title:"Confirm the source of natural-gas use", body:"Record cooking and heating schedules, then compare with a similar event. Focus on the equipment responsible for the measured load."});
  }
  return items.slice(0, 4);
}

const byId = id => document.getElementById(id);
const sectionChecks = qualityIds.map(id => {
  const select = byId(id);
  const section = select.closest("fieldset");
  const fields = [...section.querySelectorAll("input")].filter(input => input.id !== "attendees");
  const note = document.createElement("p");
  note.className = "check-note";
  note.id = id + "Note";
  section.append(note);
  select.setAttribute("aria-describedby", note.id);
  return {select, fields, note};
});

function checkSections() {
  const quality = currentQuality();
  for (const {select, fields, note} of sectionChecks) {
    const chosen = isRecorded(select.value);
    const started = fields.some(input => input.value !== "" || input.validity.badInput);
    const incomplete = fields.find(input => !input.validity.valid || input.value === "");
    const pending = chosen ? incomplete : started ? select : null;
    if (pending) quality[select.id] = "not-recorded";
    note.dataset.state = pending ? "pending" : chosen ? "ready" : "empty";
    note.textContent = pending ? (chosen ? "Check every field above. Enter 0 only if you know there was none." : "Choose how you got these figures to include them in the totals.")
      : chosen ? (select.value === "measured" ? "Included as measured" : "Included as an estimate") : "Skip this section if you have no figures.";
  }
  return quality;
}

function calculate(event) {
  if (event) event.preventDefault();
  const data = Object.fromEntries(numericIds.map(id => [id, read(id)]));
  const quality = checkSections();
  const metrics = metricsFor(data, quality);
  const attendees = Math.max(1, data.attendees);
  document.getElementById("results-title").textContent = document.getElementById("eventName").value.trim() || "Event snapshot";
  byId("resultStage").textContent = byId("eventStage").selectedOptions[0].text;
  document.getElementById("totalCarbon").textContent = metrics.carbonRecorded ? fmt(metrics.total) : "N/A";
  byId("carbonLabel").textContent = !metrics.carbonRecorded ? "Add travel or energy figures to see a carbon estimate." : metrics.carbonComplete ? "kg CO2e from travel and energy" : isRecorded(quality.travelQuality) ? "kg CO2e from travel only" : "kg CO2e from energy only";
  document.getElementById("perAttendee").textContent = metrics.carbonRecorded && data.attendees ? `${(metrics.total / attendees).toFixed(1)} kg` : "N/A";
  document.getElementById("wasteTotal").textContent = isRecorded(quality.wasteQuality) ? `${fmt(metrics.wasteTotal)} lb` : "N/A";
  document.getElementById("diversion").textContent = isRecorded(quality.wasteQuality) && metrics.wasteTotal ? `${Math.round(metrics.diversion)}%` : "N/A";
  document.getElementById("foodWasteTotal").textContent = isRecorded(quality.foodQuality) ? `${metrics.foodWaste.toFixed(1)} lb` : "N/A";
  document.getElementById("singleUseTotal").textContent = isRecorded(quality.singleUseQuality) ? `${fmt(metrics.singleUse)} items` : "N/A";
  document.getElementById("dataCoverage").textContent = `${metrics.completeness} of 5`;
  byId("totalCarbon").hidden = !metrics.carbonRecorded;
  document.querySelector(".breakdown").hidden = !metrics.carbonRecorded;
  byId("travelCarbon").parentElement.hidden = !isRecorded(quality.travelQuality);
  for (const id of ["gasCarbon", "electricityCarbon"]) byId(id).parentElement.hidden = !isRecorded(quality.energyQuality);
  byId("reviewNote").textContent = sectionChecks.some(s => s.note.dataset.state === "pending")
    ? "Check the highlighted sections before saving."
    : byId("eventStage").value === "Planning estimate" ? "Planning only. Select “After the event” when you have the final counts."
    : !byId("eventName").value.trim() || !byId("eventDate").value || !data.attendees ? "Add the event name, date and attendance."
    : metrics.completeness ? "Ready to save. Thank you for recording these figures." : "Complete at least one section to save.";
  document.getElementById("travelCarbon").textContent = fmt(metrics.travel);
  document.getElementById("electricityCarbon").textContent = fmt(metrics.electricity);
  document.getElementById("gasCarbon").textContent = fmt(metrics.gas);
  const max = Math.max(metrics.travel, metrics.electricity, metrics.gas, 1);
  document.getElementById("travelBar").style.width = `${(metrics.travel / max) * 100}%`;
  document.getElementById("electricityBar").style.width = `${(metrics.electricity / max) * 100}%`;
  document.getElementById("gasBar").style.width = `${(metrics.gas / max) * 100}%`;
  const list = document.getElementById("recommendations");
  list.innerHTML = "";
  recommendations(data, metrics, quality).filter(item => data.attendees || !item.body.includes("per attendee") && !item.body.includes("attendees per")).forEach(item => {
    const li = document.createElement("li");
    li.innerHTML = `<b>${escapeHtml(item.title)}</b><p>${escapeHtml(item.body)}</p>`;
    list.appendChild(li);
  });
}

function eventLabel(record) { return `${record.name} · ${record.date || "No date"}`; }

function updateBaselineStatus() {
  const records = storedEvents();
  const title = document.getElementById("baselineStatus");
  const detail = document.getElementById("baselineDetail");
  if (!records.length) {
    title.textContent = "First time here?";
    detail.textContent = "Try the example to see how a community dinner is recorded."; 
  } else {
    title.textContent = `Baseline started with “${records[0].name}”`;
    detail.textContent = records.length === 1 ? "Save a later comparable event to begin measuring change." : `${records.length} completed events are available for comparison.`;
  }
}

function saveCompletedEvent() {
  const message = document.getElementById("saveMessage");
  if (byId("eventStage").value !== "Post-event actual") { message.textContent = "Choose “After the event” under Event stage before saving."; byId("eventStage").focus(); return; }
  if (!byId("planner").reportValidity()) return;
  const checked = checkSections();
  for (const {select, fields, note} of sectionChecks) {
    if (note.dataset.state !== "pending") continue;
    message.textContent = note.textContent;
    (isRecorded(select.value) ? fields.find(input => !input.value || !input.validity.valid) : select).focus();
    return;
  }
  if (!Object.values(checked).some(isRecorded)) { message.textContent = "Add figures for at least one section."; return; }
  const name = document.getElementById("eventName").value.trim();
  if (!name) { message.textContent = "Enter an event name before saving."; document.getElementById("eventName").focus(); return; }
  const date = document.getElementById("eventDate").value;
  if (!date) { message.textContent = "Enter the event date before saving."; document.getElementById("eventDate").focus(); return; }
  const data = Object.fromEntries(numericIds.map(id => [id, read(id)]));
  if (!data.attendees) { message.textContent = "Enter the actual attendee count before saving."; document.getElementById("attendees").focus(); return; }
  const quality = currentQuality();
  const record = normalizeRecord({id:`${Date.now()}-${Math.random().toString(16).slice(2)}`, savedAt:new Date().toISOString(), name, date, eventType:document.getElementById("eventType").value, actionsTested:document.getElementById("actionsTested").value.trim(), data, quality});
  const records = storedEvents();
  if (records.some(r => r.name === name && r.date === date && JSON.stringify(r.data) === JSON.stringify(data) && qualityIds.every(id => quality[id] === r.quality[id]) && r.actionsTested === record.actionsTested && r.eventType === record.eventType)) {
    message.textContent = "This event is already saved. You can find it in Progress.";
    return;
  }
  if (editing) {
    const index = records.findIndex(r => r.id === editing.id && r.savedAt === editing.savedAt);
    if (index < 0) { message.textContent = "This record changed elsewhere. Reopen it from Progress."; return; }
    records[index] = {...record, id:editing.id};
  } else records.push(record);
  try { writeEvents(records); } catch { message.textContent = "This browser could not save the event. Check site-storage settings or available space."; return; }
  message.textContent = `Saved “${name}” in this browser. Open Progress to compare events or download a copy.`;
  finishDraft(editing ? {...record,id:editing.id} : record);
  byId("reviewNote").textContent = "Record saved.";
  renderHistory();
}

function differenceText(base, follow, lowerIsBetter, unit) {
  const change = follow - base;
  const improved = lowerIsBetter ? change < 0 : change > 0;
  const same = Math.abs(change) < 0.005;
  return {text:same ? "No material change" : `${change > 0 ? "+" : ""}${change.toFixed(2)}${unit} vs baseline`, className:same ? "" : improved ? "improved" : "worsened"};
}

function setComparisonMetric(valueId, detailId, display, result) {
  document.getElementById(valueId).textContent = display;
  const detail = document.getElementById(detailId);
  detail.textContent = result.text;
  detail.className = result.className;
}

function setUnavailable(valueId, detailId, message) {
  document.getElementById(valueId).textContent = "N/A";
  const detail = document.getElementById(detailId);
  detail.textContent = message;
  detail.className = "";
}

function renderComparison() {
  const records = storedEvents();
  const base = records.find(item => item.id === document.getElementById("baselineEvent").value);
  const follow = records.find(item => item.id === document.getElementById("followupEvent").value);
  const ready = Boolean(base && follow && base.id !== follow.id);
  const empty = document.getElementById("comparisonEmpty");
  empty.hidden = ready;
  empty.textContent = records.length === 0 ? "Save the first completed event to establish a baseline." : records.length === 1 ? "Baseline established. Save a later comparable event to measure change." : "Choose two different events to compare.";
  document.getElementById("comparisonGrid").hidden = !ready;
  const actions = document.getElementById("actionsCompared");
  actions.hidden = !ready;
  if (!ready) return;
  actions.querySelector("span").textContent = follow.actionsTested || "No actions were recorded.";
  if (base.metrics.carbonComplete && follow.metrics.carbonComplete) {
    setComparisonMetric("compareCarbon", "compareCarbonDetail", `${fmt(follow.metrics.total)} kg`, differenceText(base.metrics.total, follow.metrics.total, true, " kg"));
    setComparisonMetric("comparePerPerson", "comparePerPersonDetail", `${follow.metrics.perAttendee.toFixed(2)} kg`, differenceText(base.metrics.perAttendee, follow.metrics.perAttendee, true, " kg"));
  } else {
    setUnavailable("compareCarbon", "compareCarbonDetail", "Travel and energy are needed in both events");
    setUnavailable("comparePerPerson", "comparePerPersonDetail", "Travel and energy are needed in both events");
  }
  if (isRecorded(base.quality.wasteQuality) && isRecorded(follow.quality.wasteQuality)) {
    setComparisonMetric("compareDiversion", "compareDiversionDetail", `${Math.round(follow.metrics.diversion)}%`, differenceText(base.metrics.diversion, follow.metrics.diversion, false, " points"));
    setComparisonMetric("compareWaste", "compareWasteDetail", `${follow.metrics.wastePerAttendee.toFixed(2)} lb`, differenceText(base.metrics.wastePerAttendee, follow.metrics.wastePerAttendee, true, " lb/person"));
  } else {
    setUnavailable("compareDiversion", "compareDiversionDetail", "Waste data is needed in both events");
    setUnavailable("compareWaste", "compareWasteDetail", "Waste data is needed in both events");
  }
  if (isRecorded(base.quality.foodQuality) && isRecorded(follow.quality.foodQuality)) setComparisonMetric("compareFoodWaste", "compareFoodWasteDetail", `${follow.metrics.foodWastePerAttendee.toFixed(2)} lb`, differenceText(base.metrics.foodWastePerAttendee, follow.metrics.foodWastePerAttendee, true, " lb/person"));
  else setUnavailable("compareFoodWaste", "compareFoodWasteDetail", "Food-waste data is needed in both events");
  if (isRecorded(base.quality.singleUseQuality) && isRecorded(follow.quality.singleUseQuality)) setComparisonMetric("compareSingleUse", "compareSingleUseDetail", follow.metrics.singleUsePerAttendee.toFixed(2), differenceText(base.metrics.singleUsePerAttendee, follow.metrics.singleUsePerAttendee, true, " items/person"));
  else setUnavailable("compareSingleUse", "compareSingleUseDetail", "Single-use data is needed in both events");
}

function fill(values) { numericIds.forEach(id => { document.getElementById(id).value = values[id] ?? 0; }); }

function loadRecord(id) {
  const record = storedEvents().find(item => item.id === id);
  if (!record) return;
  if (!canReplace()) return;
  finishDraft(record);
  fill(record.data);
  qualityIds.forEach(q => { document.getElementById(q).value = record.quality[q]; });
  for (const {select, fields} of sectionChecks) {
    if (!isRecorded(select.value)) fields.forEach(field => { field.value = ""; });
  }
  document.getElementById("eventName").value = record.name;
  document.getElementById("eventDate").value = record.date || "";
  document.getElementById("eventStage").value = record.stage;
  document.getElementById("eventType").value = record.eventType;
  document.getElementById("actionsTested").value = record.actionsTested;
  calculate();
  showTab(document.getElementById("tab-planner"));
  byId("saveMessage").textContent = "Save changes to update this event. Clear the form to start another.";
}

function removeRecord(id) {
  const records = storedEvents();
  const record = records.find(item => item.id === id);
  if (!record || !window.confirm(`Remove the saved record “${record.name}”? This cannot be undone.`)) return;
  writeEvents(records.filter(item => item.id !== id));
  if (editing?.id === id) finishDraft();
  renderHistory();
}

function renderHistory() {
  const records = storedEvents();
  document.getElementById("savedCount").textContent = `${records.length} saved event${records.length === 1 ? "" : "s"}`;
  document.getElementById("historyEmpty").hidden = records.length > 0;
  document.getElementById("downloadCsv").disabled = records.length === 0;
  const rows = document.getElementById("historyRows");
  rows.innerHTML = "";
  records.slice().reverse().forEach(record => {
    const row = document.createElement("tr");
    const carbon = record.metrics.carbonRecorded ? fmt(record.metrics.total) : "N/A";
    row.innerHTML = `<td>${escapeHtml(record.name)}</td><td>${escapeHtml(record.eventType)}</td><td>${escapeHtml(record.date || "N/A")}</td><td>${fmt(record.data.attendees)}</td><td>${carbon}</td><td>${isRecorded(record.quality.wasteQuality) ? record.metrics.wastePerAttendee.toFixed(2)+" lb" : "N/A"}</td><td>${isRecorded(record.quality.foodQuality) ? record.metrics.foodWastePerAttendee.toFixed(2)+" lb" : "N/A"}</td><td>${isRecorded(record.quality.singleUseQuality) ? record.metrics.singleUsePerAttendee.toFixed(2) : "N/A"}</td><td>${record.metrics.completeness} of 5</td><td><button class="load-record" type="button" data-load="${escapeHtml(record.id)}">Load</button> <button class="remove-record" type="button" data-remove="${escapeHtml(record.id)}">Remove</button></td>`;
    rows.appendChild(row);
    row.querySelector(".load-record").textContent = "Edit";
  });
  rows.querySelectorAll("[data-load]").forEach(button => button.addEventListener("click", () => loadRecord(button.dataset.load)));
  rows.querySelectorAll("[data-remove]").forEach(button => button.addEventListener("click", () => removeRecord(button.dataset.remove)));
  const baseline = document.getElementById("baselineEvent");
  const followup = document.getElementById("followupEvent");
  const priorBase = baseline.value;
  const priorFollow = followup.value;
  const options = records.map(record => `<option value="${escapeHtml(record.id)}">${escapeHtml(eventLabel(record))}</option>`).join("");
  baseline.innerHTML = options;
  followup.innerHTML = options;
  if (records.length) {
    baseline.value = records.some(item => item.id === priorBase) ? priorBase : records[0].id;
    followup.value = records.some(item => item.id === priorFollow && item.id !== baseline.value) ? priorFollow : records[records.length - 1].id;
  }
  drawHistory(records);
  updateBaselineStatus();
  renderComparison();
}

function csvCell(value) {
  const raw = String(value ?? "");
  const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

function downloadCsv(headerOnly = false) {
  const records = storedEvents();
  if (!records.length && headerOnly !== true) return;
  const header = ["Event","Type","Date","Actions tested","Saved at","Duration hours","Attendees","Vehicles","Average round-trip miles","Electricity kWh","Natural gas therms","Landfill lb","Recycling lb","Compost lb","Plates or bowls","Cups","Cutlery sets","Bottles","Meals ordered","Meals served","Preparation waste lb","Unserved food lb","Plate waste lb","Travel data quality","Energy data quality","Waste data quality","Single-use data quality","Food data quality","Total kg CO2e","kg CO2e per attendee","Total waste lb","Waste per attendee lb","Waste kept out of landfill %","Food waste lb","Food waste per attendee lb","Single-use items","Single-use items per attendee","Data coverage out of 5"];
  const lines = [header, ...records.map(r => [r.name,r.eventType,r.date,r.actionsTested,r.savedAt,r.data.duration,r.data.attendees,r.data.vehicles,r.data.miles,r.data.electricity,r.data.gas,r.data.landfill,r.data.recycling,r.data.compost,r.data.plates,r.data.cups,r.data.cutlery,r.data.bottles,r.data.ordered,r.data.served,r.data.foodPrepWaste,r.data.foodUnservedWaste,r.data.foodPlateWaste,r.quality.travelQuality,r.quality.energyQuality,r.quality.wasteQuality,r.quality.singleUseQuality,r.quality.foodQuality,r.metrics.total.toFixed(1),r.metrics.perAttendee.toFixed(2),r.metrics.wasteTotal.toFixed(1),r.metrics.wastePerAttendee.toFixed(2),r.metrics.diversion.toFixed(1),r.metrics.foodWaste.toFixed(1),r.metrics.foodWastePerAttendee.toFixed(2),r.metrics.singleUse,r.metrics.singleUsePerAttendee.toFixed(2),r.metrics.completeness])];
  if (headerOnly === true) return header;
  records.forEach(({quality, metrics}, index) => {
    const row = lines[index + 1];
    const metricsBySection = {wasteQuality:[30,31,32], foodQuality:[33,34], singleUseQuality:[35,36]};
    for (const {select, fields} of sectionChecks) {
      if (isRecorded(quality[select.id])) continue;
      fields.forEach(field => { row[5 + numericIds.indexOf(field.id)] = ""; });
      metricsBySection[select.id]?.forEach(column => { row[column] = ""; });
    }
    if (!metrics.carbonRecorded) row[28] = row[29] = "";
    if (!metrics.wasteTotal) row[32] = "";
  });
  const blob = new Blob([lines.map(row => row.map(csvCell).join(",")).join("\r\n")], {type:"text/csv;charset=utf-8"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "ismaili-center-event-sustainability-history.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function loadSample() {
  if (!canReplace()) return;
  finishDraft();
  fill(sample);
  qualityIds.forEach(id => { document.getElementById(id).value = "estimated"; });
  document.getElementById("eventName").value = "Large community dinner example";
  document.getElementById("eventDate").value = "";
  document.getElementById("eventType").value = "Community meal";
  document.getElementById("eventStage").value = "Planning estimate";
  document.getElementById("actionsTested").value = "";
  document.getElementById("saveMessage").textContent = "Example loaded. Replace every value and data-quality label before using it for a real event.";
  calculate();
}

function resetForm() {
  if (!canReplace()) return;
  finishDraft();
  fill(blank);
  qualityIds.forEach(id => { document.getElementById(id).value = "not-recorded"; });
  document.getElementById("eventName").value = "";
  document.getElementById("eventDate").value = "";
  document.getElementById("eventType").value = "Community meal";
  document.getElementById("eventStage").value = "Planning estimate";
  document.getElementById("actionsTested").value = "";
  document.getElementById("saveMessage").textContent = "Form reset. Saved event history was not changed.";
  calculate();
}

function showTab(tab) {
  tabs.forEach(item => {
    const selected = item === tab;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    document.getElementById(item.getAttribute("aria-controls")).hidden = !selected;
  });
  tab.focus();
  window.scrollTo({top:0, behavior:"smooth"});
}

tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => showTab(tab));
  tab.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    showTab(tabs[next]);
  });
});

const draftKey = storageKey + "-draft";
const controls = [...byId("planner").querySelectorAll("input,select")];
let editing = null, dirty = false;
function canReplace() {
  return !dirty || confirm("Replace your unfinished draft? Saved events will stay in Progress.");
}
function setMode(record) {
  editing = record ? {id:record.id, savedAt:record.savedAt} : null;
  byId("saveEvent").textContent = editing ? "Save changes" : "Save completed event";
  byId("draftStatus").textContent = editing ? "Editing a saved event. Clear the form to start another." : "";
}
function finishDraft(record) {
  setMode(record);
  dirty = false;
  try { localStorage.removeItem(draftKey); } catch { byId("draftStatus").textContent = "Browser storage unavailable."; }
}
function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey));
    if (!draft) return;
    for (const field of controls) field.value = draft.values[field.id] ?? "";
    setMode(draft.editing);
    dirty = true;
    byId("draftStatus").textContent += " Draft restored on this device.";
  } catch { byId("draftStatus").textContent = "Could not restore a draft. Check browser storage."; }
}
byId("planner").addEventListener("input", () => {
  dirty = true;
  byId("saveMessage").textContent = "";
  calculate();
  try {
    const values = Object.fromEntries(controls.map(field => [field.id,field.value]));
    localStorage.setItem(draftKey, JSON.stringify({values,editing}));
    byId("draftStatus").textContent = editing ? "Draft saved locally. Choose Save changes to update the event." : "Draft saved on this device.";
  } catch { byId("draftStatus").textContent = "Draft could not be saved. Print a copy before leaving."; }
});
byId("planner").addEventListener("submit", event => {
  calculate(event);
  byId("results-title").focus();
});
document.getElementById("loadSample").addEventListener("click", loadSample);
document.getElementById("printSummary").addEventListener("click", () => window.print());
document.getElementById("saveEvent").addEventListener("click", saveCompletedEvent);
document.getElementById("downloadCsv").addEventListener("click", downloadCsv);
document.getElementById("baselineEvent").addEventListener("change", renderComparison);
document.getElementById("followupEvent").addEventListener("change", renderComparison);
document.getElementById("reset").addEventListener("click", resetForm);
document.getElementById("viewProgress").addEventListener("click", () => showTab(document.getElementById("tab-progress")));

function drawHistory(records) {
  byId("trend").hidden = !records.length;
  byId("attendanceSummary").textContent = records.length + " events recorded with " + fmt(records.reduce((sum,r)=>sum+r.data.attendees,0)) + " total visits.";
  const index = byId("metricChoice").selectedIndex;
  const key = ["wastePerAttendee","foodWastePerAttendee","singleUsePerAttendee","perAttendee"][index];
  const rows = records.filter(r => index === 3 ? r.metrics.carbonComplete : isRecorded(r.quality[qualityIds[index+2]])).sort((a,b)=>a.date.localeCompare(b.date));
  byId("trendNote").textContent = rows.length ? "Showing the latest " + Math.min(rows.length,10) + " events with these figures, including estimates." : "No events have enough information for this measure yet.";
  const recent = rows.slice(-10);
  const max = Math.max(...recent.map(r=>r.metrics[key]),0) || 1;
  byId("bars").replaceChildren(...recent.map(r=>{
    const row = document.createElement("div");
    row.textContent = eventLabel(r) + " · " + r.metrics[key].toFixed(2);
    const bar = document.createElement("meter");
    bar.max = max;
    bar.value = r.metrics[key];
    bar.setAttribute("aria-label", r.name);
    row.append(bar);
    return row;
  }));
}
byId("metricChoice").onchange = () => drawHistory(storedEvents());
function readExport(text) {
  const header = downloadCsv(true);
  const lines = text.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  if (lines.shift() !== header.map(csvCell).join(",") || !lines.length) throw Error();
  return lines.map(line => {
    const cells = [...line.matchAll(/"((?:[^"]|"")*)"/g)];
    if (cells.length !== header.length || cells.map(m=>m[0]).join(",") !== line) throw Error();
    const row = cells.map(m=>m[1].replaceAll('""','"').replace(/^'(?=\s*[=+@-])/,""));
    const [name,eventType,date,actionsTested,savedAt] = row;
    const dateTest = byId("eventDate").cloneNode();
    dateTest.value = date;
    if (!dateTest.value || !name.trim() || !Number.isFinite(Date.parse(savedAt)) ||
        ![...byId("eventType").options].some(option=>option.value===eventType)) throw Error();
    const quality = Object.fromEntries(qualityIds.map((id,i)=>[id,row[23+i]]));
    if (Object.values(quality).some(q=>!["estimated","measured","not-recorded"].includes(q))) throw Error();
    const data = {};
    numericIds.forEach((id,i)=>{
      const input = byId(id).cloneNode();
      input.value = row[5+i];
      if (!input.validity.valid || (row[5+i] && !input.value)) throw Error();
      data[id] = Number(input.value);
    });
    for (const {select,fields} of sectionChecks) {
      if (isRecorded(quality[select.id]) && fields.some(f=>!row[5+numericIds.indexOf(f.id)])) throw Error();
    }
    return normalizeRecord({id:crypto.randomUUID(),name,eventType,date,actionsTested,savedAt,quality,data});
  });
}
byId("restore").onclick = () => byId("csvFile").click();
byId("csvFile").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const status = byId("importStatus");
  try {
    if (file.size > 5000000) throw Error();
    const incoming = readExport(await file.text());
    const records = storedEvents();
    const key = r=>JSON.stringify([r.name.trim().toLowerCase(),r.date,r.eventType]);
    const seen = new Set(records.map(key));
    const additions = incoming.filter(r=>{
      if (seen.has(key(r))) return false;
      seen.add(key(r));
      return true;
    });
    if (additions.length) writeEvents(records.concat(additions));
    status.textContent = "Events added: " + additions.length + ". Skipped with the same name, date and type: " + (incoming.length-additions.length) + ".";
    renderHistory();
  } catch {
    status.textContent = "Import failed. Use an original planner CSV under 5 MB and check browser storage.";
  }
};
restoreDraft();
calculate();
renderHistory();
