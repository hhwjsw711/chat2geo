"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Search } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import useZoomRequestStore from "../stores/use-map-zoom-request-store";
import useToastMessageStore from "@/stores/use-toast-message-store";

// Tianditu geocoder response (called directly from the browser).
// Note: the API must be called from the browser rather than the server
// because Tianditu's CloudWAF blocks datacenter IPs (e.g. Vercel) with an
// HTML block page (HTTP 418). Browser requests, like the tile requests,
// come from real user IPs and pass the WAF.
interface TiandituGeocodeResponse {
  status?: string;
  msg?: string;
  location?: {
    lon?: string;
    lat?: string;
    keyWord?: string;
  };
}

export default function AddressSearch() {
  const [address, setAddress] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { setToastMessage } = useToastMessageStore();

  const setZoomToAddressRequest = useZoomRequestStore(
    (state) => state.setZoomToAddressRequest
  );

  useEffect(() => {
    if (error) {
      setToastMessage(error, "error");
    }
  }, [error, setToastMessage]);

  const handleGeocode = async () => {
    if (!address.trim()) return;

    const tiandituKey = process.env.NEXT_PUBLIC_TIANDITU_KEY;

    try {
      setLoading(true);

      // Preferred path: call the Tianditu geocoder directly from the
      // browser (same-origin policy satisfied by the browser's own
      // Origin/Referer, and Tianditu's browser-type key check passes
      // for genuine browser traffic).
      if (tiandituKey) {
        const ds = encodeURIComponent(
          JSON.stringify({ keyWord: address })
        );
        const url = `https://api.tianditu.gov.cn/geocoder?ds=${ds}&tk=${tiandituKey}`;

        const response = await fetch(url, { method: "POST" });
        const raw = await response.text();
        let data: TiandituGeocodeResponse;
        try {
          data = JSON.parse(raw);
        } catch {
          setError(
            "地理编码服务暂时不可用（上游返回了拦截页），请稍后再试。"
          );
          setLoading(false);
          return;
        }

        const ok = data.status === "0" || data.status === "200";
        const lon = parseFloat(data.location?.lon || "");
        const lat = parseFloat(data.location?.lat || "");

        if (ok && !isNaN(lon) && !isNaN(lat)) {
          setError(null);
          setZoomToAddressRequest({ lat, lng: lon });
          setOpen(false);
        } else {
          setError(
            data.msg === "权限类型错误"
              ? "天地图 key 权限校验失败，请检查浏览器端 key 配置。"
              : "未找到该地址，请尝试更具体的名称。"
          );
        }
      } else {
        // Fallback for local development without a public key:
        // use the internal server-side proxy route.
        const response = await fetch("/api/services/google-maps/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address }),
        });

        const data: {
          results?: { geometry: { location: { lat: number; lng: number } } }[];
          error?: string;
        } = await response.json();

        if (response.ok && data.results && data.results[0]) {
          setError(null);
          setZoomToAddressRequest(data.results[0].geometry.location);
          setOpen(false);
        } else {
          setError(data.error || "Failed to geocode address.");
        }
      }
    } catch (err) {
      setError("An error occurred while fetching the geocode.");
    }
    setLoading(false);
    setAddress("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="bg-background rounded-xl [&_svg]:size-5"
            >
              <Search className="text-foreground" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Search Address</TooltipContent>
      </Tooltip>
      <PopoverContent className="w-80">
        <div className="relative">
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleGeocode();
              }
            }}
            placeholder="Enter an address"
            className="w-full pl-10"
          />
          <Button
            onClick={() => handleGeocode()}
            variant="ghost"
            className="absolute inset-y-0 left-0 flex items-center px-2"
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-foreground" />
            ) : (
              <Search className="w-4 h-4 text-foreground" />
            )}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
