// The parent and the map exchange only the public demo locations and selection.
(() => {
  const source = "pitchaudit-google-map";
  let map;
  let locations;
  let buttons = [];
  let selected = 0;
  function notify(type, index) {
    window.parent.postMessage({ source, type, index }, window.location.origin);
  }
  function choose(index, reveal) {
    if (!Number.isInteger(index) || index < 0 || index >= locations.length)
      return;
    selected = index;
    buttons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(i === index)),
    );
    const position = locations[index];
    if (reveal && map && !map.getBounds()?.contains(position))
      map.panTo(position);
  }
  function drawMap() {
    const maps = window.google.maps;
    map = new maps.Map(document.getElementById("map"), {
      center: { lat: 30.27, lng: -97.743 },
      zoom: 13,
      mapTypeId: "roadmap",
      zoomControl: true,
      streetViewControl: false,
      mapTypeControl: false,
      fullscreenControl: false,
      gestureHandling: "cooperative",
      clickableIcons: false,
      keyboardShortcuts: true,
    });
    const bounds = new maps.LatLngBounds();
    for (const point of locations) bounds.extend(point);
    map.fitBounds(bounds, 42);
    const layer = new maps.OverlayView();
    layer.onAdd = function () {
      const pane = this.getPanes().overlayMouseTarget;
      buttons = locations.map((point, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pin";
        button.title = point.name;
        button.setAttribute("aria-label", "Select " + point.name);
        const label = document.createElement("b");
        label.textContent = String(index + 1);
        button.append(label);
        maps.OverlayView.preventMapHitsAndGesturesFrom(button);
        button.addEventListener("click", () => {
          choose(index, false);
          notify("selected", index);
        });
        pane.append(button);
        return button;
      });
      choose(selected, false);
    };
    layer.draw = function () {
      const projection = this.getProjection();
      buttons.forEach((button, index) => {
        const point = locations[index];
        const pixel = projection.fromLatLngToDivPixel(
          new maps.LatLng(point.lat, point.lng),
        );
        if (pixel) {
          button.style.left = pixel.x + "px";
          button.style.top = pixel.y + "px";
        }
      });
    };
    layer.onRemove = () => {
      buttons.forEach((button) => button.remove());
      buttons = [];
    };
    layer.setMap(map);
    maps.event.addListenerOnce(map, "tilesloaded", () => {
      document.getElementById("status")?.remove();
      notify("visible");
    });
  }
  window.addEventListener("message", (event) => {
    const message = event.data;
    if (
      window.parent === window ||
      event.origin !== window.location.origin ||
      event.source !== window.parent ||
      message?.source !== source
    )
      return;
    if ((message.type === "select" || message.type === "focus") && locations) {
      choose(message.index, true);
      if (message.type === "focus")
        buttons[message.index]?.focus({ preventScroll: true });
      return;
    }
    if (message.type !== "initialize" || locations) return;
    if (
      !message.key ||
      !Array.isArray(message.locations) ||
      !message.locations.length
    ) {
      notify("unavailable");
      return;
    }
    locations = message.locations;
    choose(message.index, false);
    window.gm_authFailure = () => notify("unavailable");
    window.pitchAuditGoogleReady = () => {
      try {
        drawMap();
      } catch {
        notify("unavailable");
      }
    };
    const script = document.createElement("script");
    const url = new URL("https://maps.googleapis.com/maps/api/js");
    url.search = new URLSearchParams({
      key: message.key,
      callback: "pitchAuditGoogleReady",
      loading: "async",
      v: "quarterly",
      auth_referrer_policy: "origin",
    }).toString();
    script.src = url.href;
    script.async = true;
    script.nonce = document.querySelector("script[nonce]").nonce;
    script.onerror = () => notify("unavailable");
    document.head.append(script);
  });
})();
