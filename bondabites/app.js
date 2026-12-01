(() => {
  "use strict";

  // Register Service Worker safely only on http/https (no console error when opened via file://)
  if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  const SIZES = {
    S: { label: "Small", basePrice: 25 },
    M: { label: "Medium", basePrice: 29 },
    L: { label: "Large", basePrice: 35 },
  };

  const INGREDIENTS = [
    { id: "maida", name: "Maida", price: 10, img: "./ing-maida.png", color: "#f6efe2" },
    { id: "onion", name: "Onion", price: 6, img: "./ing-onion.png", color: "#d6709e" },
    { id: "chilli", name: "Green chilli", price: 4, img: "./ing-chilli.png", color: "#5cb832" },
    { id: "cumin", name: "Cumin seeds", price: 3, img: "./ing-cumin.png", color: "#8c5b2b" },
  ];

  const ADDONS = [
    { id: "vadai", name: "Medu Vadai", price: 20, img: "./addon-vadai.png", layerId: "plate-layer-vadai" },
    { id: "bajji", name: "Bajji", price: 15, img: "./addon-bajji.png", layerId: "plate-layer-bajji" },
    { id: "coconut", name: "Coconut", fullName: "Coconut chutney", price: 0, img: "./addon-chutney-coconut.png", layerId: "plate-layer-coconut" },
    { id: "mint", name: "Mint", fullName: "Mint chutney", price: 5, img: "./addon-chutney-mint.png", layerId: "plate-layer-mint" },
    { id: "tomato", name: "Tomato", fullName: "Tomato chutney", price: 5, img: "./addon-chutney-tomato.png", layerId: "plate-layer-tomato" },
  ];

  const SIDES = [
    { id: "murukku", name: "Murukku", price: 15, img: "./side-murukku.png" },
    { id: "sweet-poli", name: "Sweet poli", price: 25, img: "./side-sweet-poli.png" },
    { id: "tea", name: "Masala Tea", price: 12, img: "./side-tea.png" },
    { id: "coffee", name: "Filter Coffee", price: 15, img: "./side-coffee.png" },
    { id: "extra-bonda", name: "Extra Bonda", price: 20, img: "./side-bonda.png" },
  ];

  const state = {
    screen: "build", // build | cart | kitchen
    size: "M",
    ingredients: new Set(["maida", "onion", "chilli", "cumin"]), // user can toggle all 4; let's start empty or allow 1 click! Wait: PDF checklist says "Plate starts empty. Ingredients pour one by one." -> START EMPTY!
    addons: new Set(),
    isFrying: false,
    isFried: false,
    inCart: false,
    bondaQty: 1,
    sides: {}, // { [sideId]: qty }
    speedUp: false,
    orderNumber: 357,
    totalSeconds: 270, // 04:30
    remainingSeconds: 270,
    timerHandle: null,
    notifyEnabled: false,
    lastHint: "Tap ingredients below to pour them onto your banana leaf",
  };

  // Enforce checklist: "Plate starts empty. Ingredients pour one by one."
  state.ingredients = new Set();

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(showToast._tid);
    showToast._tid = setTimeout(() => t.classList.add("hidden"), 2400);
  }

  function getConfiguredBondaUnitPrice() {
    let price = SIZES[state.size].basePrice;
    for (const id of state.ingredients) {
      const ing = INGREDIENTS.find((i) => i.id === id);
      if (ing) price += ing.price;
    }
    return price;
  }

  function getPlateAddonsTotal() {
    let sum = 0;
    for (const id of state.addons) {
      const a = ADDONS.find((x) => x.id === id);
      if (a) sum += a.price;
    }
    return sum;
  }

  function getBuildScreenTotal() {
    return getConfiguredBondaUnitPrice() + getPlateAddonsTotal();
  }

  function getCartTotal() {
    const bondaLine = (state.inCart ? getConfiguredBondaUnitPrice() * state.bondaQty : 0);
    const plateAddons = state.inCart ? getPlateAddonsTotal() : 0;
    let sidesTotal = 0;
    for (const s of SIDES) {
      sidesTotal += (state.sides[s.id] || 0) * s.price;
    }
    const speedFee = state.speedUp ? 10 : 0;
    return bondaLine + plateAddons + sidesTotal + speedFee;
  }

  function getCartItemCount() {
    let c = state.inCart ? state.bondaQty : 0;
    for (const s of SIDES) c += state.sides[s.id] || 0;
    return c;
  }

  function switchScreen(next) {
    state.screen = next;
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    $(`screen-${next}`).classList.add("active");

    const titleEl = $("header-title-text");
    const brandBtn = $("btn-brand");
    const orderPill = $("order-number-pill");

    if (next === "cart") {
      titleEl.textContent = "Your Cart";
      brandBtn.classList.add("is-cart");
      orderPill.classList.add("hidden");
      renderCart();
    } else if (next === "kitchen") {
      titleEl.textContent = "BondaBites";
      brandBtn.classList.remove("is-cart");
      orderPill.classList.remove("hidden");
      $("order-number-val").textContent = String(state.orderNumber);
      renderKitchen();
    } else {
      titleEl.textContent = "BondaBites";
      brandBtn.classList.remove("is-cart");
      orderPill.classList.add("hidden");
      renderBuild();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Pour particle animation onto center of plate
  function spawnPourAnimation(sourceEl, colorHex) {
    const layer = $("pour-fx-layer");
    const plateRect = $("plate-wrapper").getBoundingClientRect();
    let startX = plateRect.width / 2;
    if (sourceEl) {
      const r = sourceEl.getBoundingClientRect();
      startX = r.left + r.width / 2 - plateRect.left;
    }
    for (let i = 0; i < 10; i++) {
      const dot = document.createElement("span");
      dot.className = "pour-particle";
      dot.style.background = colorHex;
      dot.style.left = `${plateRect.width * 0.5}px`;
      dot.style.top = `${plateRect.height * 0.42}px`;
      const jitterX = (Math.random() - 0.5) * 44;
      const jitterY = (Math.random() - 0.5) * 30;
      dot.style.setProperty("--sx", `${(startX - plateRect.width * 0.5) * 0.4}px`);
      dot.style.setProperty("--ex", `${jitterX}px`);
      dot.style.setProperty("--ey", `${jitterY}px`);
      dot.style.animationDelay = `${i * 22}ms`;
      layer.appendChild(dot);
      setTimeout(() => dot.remove(), 750);
    }
  }

  // Render Build Screen
  function renderBuild() {
    // Size buttons
    document.querySelectorAll(".size-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.size === state.size);
    });

    // Ingredients Grid
    const ingGrid = $("ingredients-grid");
    ingGrid.innerHTML = INGREDIENTS.map((ing) => {
      const active = state.ingredients.has(ing.id);
      return `
        <button type="button" class="circle-option ${active ? "selected" : ""}" data-ing="${ing.id}">
          <span class="circle-ring">
            <img src="${ing.img}" alt="${ing.name}" />
            <span class="check-badge">✓</span>
          </span>
          <span class="opt-name">${ing.name}</span>
          <span class="opt-price">+₹${ing.price}</span>
        </button>
      `;
    }).join("");

    ingGrid.querySelectorAll("[data-ing]").forEach((btn) => {
      btn.addEventListener("click", () => toggleIngredient(btn.dataset.ing, btn));
    });

    // Addons Grid
    const addonGrid = $("addons-grid");
    addonGrid.innerHTML = ADDONS.map((ad) => {
      const active = state.addons.has(ad.id);
      return `
        <button type="button" class="circle-option ${active ? "selected" : ""}" data-addon="${ad.id}">
          <span class="circle-ring">
            <img src="${ad.img}" alt="${ad.name}" />
            <span class="check-badge">✓</span>
          </span>
          <span class="opt-name">${ad.name}</span>
          <span class="opt-price ${ad.price === 0 ? "is-free" : ""}">${ad.price === 0 ? "Free" : `+₹${ad.price}`}</span>
        </button>
      `;
    }).join("");

    addonGrid.querySelectorAll("[data-addon]").forEach((btn) => {
      btn.addEventListener("click", () => toggleAddon(btn.dataset.addon, btn));
    });

    // Plate visual state
    const centerWrap = $("bonda-center-wrap");
    centerWrap.classList.remove("size-S", "size-M", "size-L");
    centerWrap.classList.add(`size-${state.size}`);
    centerWrap.classList.toggle("is-empty", state.ingredients.size === 0);
    centerWrap.classList.toggle("is-frying", state.isFrying);
    centerWrap.classList.toggle("is-fried", state.isFried);

    ADDONS.forEach((ad) => {
      const el = $(ad.layerId);
      if (el) {
        el.classList.toggle("hidden-item", !state.addons.has(ad.id));
      }
    });

    $("plate-status-hint").textContent = state.lastHint;

    // CTA state
    const total = getBuildScreenTotal();
    const addonsSum = getPlateAddonsTotal();
    const ctaBtn = $("btn-fry-or-add");
    const resetBtn = $("btn-reset-raw");

    if (state.isFrying) {
      $("cta-icon").textContent = "🔥";
      $("cta-label").textContent = "Frying in hot oil...";
      ctaBtn.classList.remove("ready-cart");
      resetBtn.classList.add("hidden");
    } else if (state.isFried) {
      $("cta-icon").textContent = "🛒";
      $("cta-label").textContent = state.inCart ? "View in Cart" : "Add to Cart";
      ctaBtn.classList.add("ready-cart");
      resetBtn.classList.remove("hidden");
    } else {
      $("cta-icon").textContent = "🔥";
      $("cta-label").textContent = "Fry Bonda";
      ctaBtn.classList.remove("ready-cart");
      resetBtn.classList.add("hidden");
    }

    const chip = $("cta-addons-chip");
    if (addonsSum > 0) {
      chip.textContent = `+₹${addonsSum}`;
      chip.classList.remove("hidden");
    } else {
      chip.classList.add("hidden");
    }
    $("cta-total-price").textContent = `₹${total}`;
    $("cart-badge").textContent = String(getCartItemCount());
  }

  function toggleIngredient(id, el) {
    if (state.isFrying) return;
    if (state.isFried) {
      state.isFried = false;
    }
    const ing = INGREDIENTS.find((i) => i.id === id);
    if (state.ingredients.has(id)) {
      state.ingredients.delete(id);
      state.lastHint = state.ingredients.size === 0
        ? "Plate is empty — tap ingredients below to build your bonda"
        : `${ing.name} removed`;
    } else {
      state.ingredients.add(id);
      state.lastHint = `${ing.name} added — keep building your bonda`;
      spawnPourAnimation(el, ing.color);
    }
    renderBuild();
  }

  function toggleAddon(id, el) {
    const ad = ADDONS.find((a) => a.id === id);
    if (state.addons.has(id)) {
      state.addons.delete(id);
      state.lastHint = `${ad.name} removed from plate`;
    } else {
      state.addons.add(id);
      state.lastHint = `${ad.fullName || ad.name} placed on banana leaf`;
      if (id === "coconut" || id === "mint" || id === "tomato") {
        const colors = { coconut: "#f7f5f0", mint: "#43a047", tomato: "#e53935" };
        spawnPourAnimation(el, colors[id]);
      }
    }
    renderBuild();
  }

  function handleFryOrAddClick() {
    if (state.isFrying) return;

    if (!state.isFried) {
      if (state.ingredients.size === 0) {
        // Auto-add base Maida so user isn't blocked, or prompt
        state.ingredients.add("maida");
        state.lastHint = "Maida batter added & dropped into hot kadai!";
      }
      state.isFrying = true;
      state.lastHint = "Sizzling in hot kadai oil...";
      renderBuild();

      setTimeout(() => {
        state.isFrying = false;
        state.isFried = true;
        state.lastHint = "Crispy golden bonda ready! Tap Add to Cart";
        renderBuild();
      }, 1500);
      return;
    }

    // Already fried -> Add to Cart and open Cart screen
    state.inCart = true;
    renderBuild();
    switchScreen("cart");
  }

  // Fly-to-cart visual animation
  function flyCardImageToCart(sourceImgEl) {
    if (!sourceImgEl) return;
    const srcRect = sourceImgEl.getBoundingClientRect();
    const targetRect = $("btn-cart-nav").getBoundingClientRect();
    const ghost = document.createElement("img");
    ghost.src = sourceImgEl.src;
    ghost.className = "fly-ghost";
    ghost.style.left = `${srcRect.left}px`;
    ghost.style.top = `${srcRect.top}px`;
    document.body.appendChild(ghost);

    requestAnimationFrame(() => {
      const dx = targetRect.left + targetRect.width / 2 - (srcRect.left + 34);
      const dy = targetRect.top + targetRect.height / 2 - (srcRect.top + 34);
      ghost.style.transform = `translate(${dx}px, ${dy}px) scale(0.25)`;
      ghost.style.opacity = "0.2";
    });

    setTimeout(() => ghost.remove(), 680);
  }

  // Render Cart Screen
  function renderCart() {
    if (!state.inCart && getCartItemCount() === 0) {
      state.inCart = true;
    }

    const sizeMeta = SIZES[state.size];
    const ingNames = INGREDIENTS.filter((i) => state.ingredients.has(i.id)).map((i) => i.name.toLowerCase());
    $("cart-bonda-title").textContent = `My BondaBites - ${sizeMeta.label}`;
    $("cart-bonda-desc").textContent = ingNames.length ? ingNames.join(", ") : "Classic golden bonda";
    $("cart-bonda-img").src = state.isFried ? "./fried-bonda.png" : "./raw-bonda.png";
    $("cart-bonda-unit-price").textContent = `₹${getConfiguredBondaUnitPrice()}`;
    $("qty-value").textContent = String(state.bondaQty);

    // Sides Carousel
    const carousel = $("sides-carousel");
    carousel.innerHTML = SIDES.map((s) => {
      const qty = state.sides[s.id] || 0;
      return `
        <div class="side-card ${qty > 0 ? "in-cart" : ""}">
          <img src="${s.img}" alt="${s.name}" class="side-card-img" />
          <div>
            <div class="side-card-title">${s.name}</div>
            <div class="side-card-row">
              <span class="side-card-price">₹${s.price}</span>
              <button type="button" class="pill-add-btn ${qty > 0 ? "added" : ""}" data-add-side="${s.id}">
                ${qty > 0 ? `Added (${qty}) ✓` : "+ Add"}
              </button>
            </div>
          </div>
        </div>
      `;
    }).join("");

    carousel.querySelectorAll("[data-add-side]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sideId = btn.dataset.addSide;
        const cardImg = btn.closest(".side-card")?.querySelector("img");
        flyCardImageToCart(cardImg);
        state.sides[sideId] = (state.sides[sideId] || 0) + 1;
        renderCart();
      });
    });

    // Speed card
    const speedCard = $("cart-speed-card");
    speedCard.classList.toggle("boosted", state.speedUp);
    $("btn-cart-speed").textContent = state.speedUp ? "Boosted (-2 min) ✓" : "+₹10 Speed up";

    // Itemized Bill
    const lines = [];
    if (state.inCart) {
      lines.push({
        label: `BondaBites (${sizeMeta.label})${state.bondaQty > 1 ? ` × ${state.bondaQty}` : ""}`,
        price: getConfiguredBondaUnitPrice() * state.bondaQty,
      });
      for (const id of state.addons) {
        const a = ADDONS.find((x) => x.id === id);
        if (a) {
          lines.push({ label: a.fullName || a.name, price: a.price, free: a.price === 0 });
        }
      }
    }
    for (const s of SIDES) {
      const qty = state.sides[s.id] || 0;
      if (qty > 0) {
        lines.push({ label: `${s.name}${qty > 1 ? ` × ${qty}` : ""}`, price: s.price * qty });
      }
    }
    if (state.speedUp) {
      lines.push({ label: "Priority Speed Up", price: 10 });
    }

    $("bill-lines").innerHTML = lines
      .map(
        (l) => `
        <div class="bill-row">
          <span>${l.label}</span>
          <span class="${l.free ? "free-tag" : ""}">${l.free ? "Free" : `₹${l.price}`}</span>
        </div>
      `
      )
      .join("");

    const total = getCartTotal();
    $("bill-total-val").textContent = `₹${total}`;
    $("place-order-total").textContent = `₹${total}`;
    $("cart-badge").textContent = String(getCartItemCount());
  }

  // Kitchen / Waiting Screen
  function startKitchenTimer() {
    clearInterval(state.timerHandle);
    state.totalSeconds = state.speedUp ? 120 : 270;
    state.remainingSeconds = state.totalSeconds;
    updateCountdownUI();

    state.timerHandle = setInterval(() => {
      if (state.remainingSeconds > 0) {
        state.remainingSeconds -= 1;
        updateCountdownUI();
      } else {
        clearInterval(state.timerHandle);
      }
    }, 1000);
  }

  function updateCountdownUI() {
    const mins = Math.floor(state.remainingSeconds / 60);
    const secs = state.remainingSeconds % 60;
    $("countdown-clock").textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    const circumference = 2 * Math.PI * 52; // 326.72
    const pct = state.totalSeconds > 0 ? state.remainingSeconds / state.totalSeconds : 0;
    $("countdown-ring-arc").style.strokeDashoffset = String(circumference * (1 - pct));

    // Advance 4 steps based on progress
    const elapsedPct = 1 - pct;
    let activeStep = 2; // Start on "Frying" cleanly like screen3
    if (elapsedPct >= 0.98 || state.remainingSeconds === 0) {
      activeStep = 3; // Ready!
      $("kitchen-headline").textContent = "Your bonda is ready!";
      $("kitchen-subcopy").textContent = "Fresh out of the kadai — grab it hot!";
    } else if (elapsedPct < 0.12 && !state.speedUp) {
      activeStep = 1;
      $("kitchen-headline").textContent = "Mixing fresh batter!";
      $("kitchen-subcopy").textContent = "Adding hand-chopped onions & green chillies.";
    } else {
      activeStep = 2;
      $("kitchen-headline").textContent = "Your bonda is frying!";
      $("kitchen-subcopy").textContent = "Hang tight, it's coming hot and fresh.";
    }

    document.querySelectorAll("#kitchen-stepper .step").forEach((el, idx) => {
      el.classList.remove("done", "active");
      const dot = el.querySelector(".step-dot");
      if (idx < activeStep) {
        el.classList.add("done");
        dot.textContent = "✓";
      } else if (idx === activeStep) {
        el.classList.add(activeStep === 3 ? "done" : "active");
        dot.textContent = activeStep === 3 ? "✓" : "🔥";
      } else {
        dot.textContent = "○";
      }
    });
  }

  function renderKitchen() {
    const speedCard = $("kitchen-speed-card");
    speedCard.classList.toggle("boosted", state.speedUp);
    $("btn-kitchen-speed").textContent = state.speedUp ? "Boosted (-2 min) ✓" : "+₹10 Speed up";

    const waitRow = $("wait-cards-row");
    const waitItems = [SIDES[2], SIDES[3], SIDES[4]]; // Masala Tea, Filter Coffee, Extra Bonda
    waitRow.innerHTML = waitItems
      .map((s) => {
        const qty = state.sides[s.id] || 0;
        return `
          <div class="wait-card">
            <img src="${s.img}" alt="${s.name}" />
            <div class="wait-card-name">${s.name}</div>
            <div class="wait-card-foot">
              <span class="wait-card-price">₹${s.price}</span>
              <button type="button" class="pill-add-btn ${qty > 0 ? "added" : ""}" data-wait-add="${s.id}">
                ${qty > 0 ? "Added ✓" : "+ Add"}
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    waitRow.querySelectorAll("[data-wait-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sideId = btn.dataset.waitAdd;
        const side = SIDES.find((x) => x.id === sideId);
        state.sides[sideId] = (state.sides[sideId] || 0) + 1;
        showToast(`${side.name} added to your active order!`);
        renderKitchen();
      });
    });

    $("kitchen-total-val").textContent = `₹${getCartTotal()}`;
    $("kitchen-items-count").textContent = `${getCartItemCount()} items`;
    $("cart-badge").textContent = String(getCartItemCount());
    updateCountdownUI();
  }

  function toggleSpeedUp() {
    state.speedUp = !state.speedUp;
    if (state.screen === "kitchen") {
      if (state.speedUp) {
        state.remainingSeconds = Math.min(state.remainingSeconds, 120);
        state.totalSeconds = Math.max(state.totalSeconds, 120);
        showToast("Priority boost activated! ETA jumped to ~2 minutes ⚡");
      }
      renderKitchen();
    } else {
      renderCart();
    }
  }

  // Event Listeners
  document.querySelectorAll(".size-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.size = btn.dataset.size;
      state.lastHint = `Size set to ${SIZES[state.size].label} (₹${SIZES[state.size].basePrice})`;
      renderBuild();
    });
  });

  $("btn-fry-or-add").addEventListener("click", handleFryOrAddClick);

  $("btn-reset-raw").addEventListener("click", () => {
    state.isFried = false;
    state.lastHint = "Back to batter mode — tweak ingredients anytime";
    renderBuild();
  });

  $("btn-cart-nav").addEventListener("click", () => {
    switchScreen("cart");
  });

  $("btn-back").addEventListener("click", () => {
    if (state.screen === "kitchen") switchScreen("cart");
    else if (state.screen === "cart") switchScreen("build");
  });

  $("btn-back-to-order").addEventListener("click", () => switchScreen("build"));

  $("qty-minus").addEventListener("click", () => {
    if (state.bondaQty > 1) {
      state.bondaQty -= 1;
      renderCart();
    }
  });
  $("qty-plus").addEventListener("click", () => {
    state.bondaQty += 1;
    renderCart();
  });

  $("btn-scroll-sides").addEventListener("click", () => {
    const el = $("sides-carousel");
    el.scrollBy({ left: 180, behavior: "smooth" });
  });

  $("sides-carousel").addEventListener("scroll", (e) => {
    const el = e.target;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const activeIdx = Math.min(4, Math.round((el.scrollLeft / maxScroll) * 4));
    document.querySelectorAll("#carousel-dots .dot").forEach((d, idx) => {
      d.classList.toggle("active", idx === activeIdx);
    });
  });

  $("btn-cart-speed").addEventListener("click", toggleSpeedUp);
  $("btn-kitchen-speed").addEventListener("click", toggleSpeedUp);

  $("btn-place-order").addEventListener("click", () => {
    state.orderNumber = 357;
    switchScreen("kitchen");
    startKitchenTimer();
    const vid = $("kitchen-video");
    if (vid) vid.play().catch(() => {});
  });

  $("btn-notify").addEventListener("click", async () => {
    state.notifyEnabled = !state.notifyEnabled;
    $("btn-notify").classList.toggle("active", state.notifyEnabled);
    $("notify-label").textContent = state.notifyEnabled ? "Alerts On ✓" : "Notify me";
    if (state.notifyEnabled) {
      if ("Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch {}
      }
      showToast("We'll alert you the moment your bonda leaves the kadai!");
    }
  });

  $("btn-track-order").addEventListener("click", () => {
    $("modal-order-no").textContent = String(state.orderNumber);
    const rows = [];
    rows.push(`<div class="bill-row"><span>BondaBites (${SIZES[state.size].label}) × ${state.bondaQty}</span><span>₹${getConfiguredBondaUnitPrice() * state.bondaQty}</span></div>`);
    for (const id of state.addons) {
      const a = ADDONS.find((x) => x.id === id);
      if (a) rows.push(`<div class="bill-row"><span>${a.fullName || a.name}</span><span>${a.price === 0 ? "Free" : `₹${a.price}`}</span></div>`);
    }
    for (const s of SIDES) {
      const q = state.sides[s.id] || 0;
      if (q > 0) rows.push(`<div class="bill-row"><span>${s.name} × ${q}</span><span>₹${s.price * q}</span></div>`);
    }
    if (state.speedUp) rows.push(`<div class="bill-row"><span>Priority Speed Up</span><span>₹10</span></div>`);
    rows.push(`<div class="bill-divider"></div><div class="bill-total-row"><span>Total Paid</span><span class="bill-total-amount">₹${getCartTotal()}</span></div>`);
    $("modal-bill-body").innerHTML = rows.join("");
    $("track-modal").classList.remove("hidden");
  });

  $("btn-close-modal").addEventListener("click", () => $("track-modal").classList.add("hidden"));
  $("track-modal").addEventListener("click", (e) => {
    if (e.target === $("track-modal")) $("track-modal").classList.add("hidden");
  });

  $("btn-new-order").addEventListener("click", () => {
    $("track-modal").classList.add("hidden");
    state.ingredients.clear();
    state.addons.clear();
    state.sides = {};
    state.bondaQty = 1;
    state.isFried = false;
    state.isFrying = false;
    state.inCart = false;
    state.speedUp = false;
    state.orderNumber += 1;
    clearInterval(state.timerHandle);
    state.lastHint = "Plate is empty — tap ingredients below to build your bonda";
    switchScreen("build");
  });

  // Initial render
  renderBuild();
})();
