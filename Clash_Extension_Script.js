const RULE_BASE = {
  type: "http",
  behavior: "classical",
  format: "yaml",
  interval: 86400
};

const HEALTH_CHECK = {
  interval: 300,
  timeout: 3000,
  url: "https://www.gstatic.com/generate_204",
  lazy: true,
  "max-failed-times": 3
};

// custom: 固定本次规则版本，避免 main 分支的 CDN 缓存混用新旧规则。
const RULE_REPO = "https://cdn.jsdelivr.net/gh/i0vo/Js@a53f27a39c35cb81d5fdf61019868d7f8d5a4df3/";
const DEFAULT_NODE = "香港HK-B01";

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function preferred(nodes, first) {
  return first && nodes.includes(first)
    ? [first, ...nodes.filter((node) => node !== first)]
    : [...nodes];
}

function main(config) {
  const nodes = unique(
    (Array.isArray(config.proxies) ? config.proxies : []).map((proxy) => proxy.name)
  );

  if (!nodes.length) {
    throw new Error("配置文件中未找到任何代理节点");
  }

  const preferredNodes = preferred(nodes, DEFAULT_NODE);
  // custom: 地区按订阅名称识别；自动测速只在同一区域内选择。
  const regions = [
    { name: "🇭🇰 香港自动", pattern: /香港|🇭🇰|\bHK\b|Hong\s*Kong/i },
    { name: "🇸🇬 新加坡自动", pattern: /新加坡|狮城|🇸🇬|\bSG\b|Singapore/i },
    { name: "🇯🇵 日本自动", pattern: /日本|东京|大阪|🇯🇵|\bJP\b|Japan/i },
    { name: "🇺🇸 美国自动", pattern: /美国|🇺🇸|\bUS\b|United\s*States/i }
  ].map((region) => ({ ...region, nodes: nodes.filter((node) => region.pattern.test(node)) }))
    .filter((region) => region.nodes.length);
  const regionalNames = regions.map((region) => region.name);
  const common = ["🔀 节点选择", "⚡ 自动选择", "DIRECT", ...regionalNames];
  const aiRegion = regions.find((region) => region.name === "🇸🇬 新加坡自动");
  const aiChoices = aiRegion ? unique([aiRegion.name, ...common]) : common;

  config.mode = "rule";
  config.ipv6 = true;
  config["find-process-mode"] = "strict";
  config["unified-delay"] = true;
  config["tcp-concurrent"] = true;
  config["geodata-loader"] = "standard";
  config["geo-auto-update"] = true;
  config["geo-update-interval"] = 24;
  // custom: Geo 数据也使用 CDN，避免后台更新回退到 GitHub 直连。
  config["geox-url"] = {
    geoip: "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geoip.dat",
    geosite: "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat",
    mmdb: "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/country.mmdb",
    asn: "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb"
  };

  config.profile = {
    ...(config.profile || {}),
    "store-selected": true,
    "store-fake-ip": true
  };

  config.dns = {
    enable: true,
    ipv6: true,
    "respect-rules": true,
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "fake-ip-filter": [
      "*.lan",
      "*.local",
      "localhost.ptlogin2.qq.com",
      "*.weixin.qq.com",
      "*.wechat.com",
      "*.servicewechat.com",
      "lens.l.google.com",
      "*.srv.nintendo.net",
      "*.stun.playstation.net",
      "xbox.*.*.microsoft.com",
      "*.xboxlive.com",
      "*.msftncsi.com",
      "*.msftconnecttest.com"
    ],
    "default-nameserver": ["119.29.29.29", "223.5.5.5"],
    nameserver: [
      "https://1.1.1.1/dns-query",
      "https://8.8.8.8/dns-query"
    ],
    "proxy-server-nameserver": [
      "https://dns.alidns.com/dns-query",
      "https://doh.pub/dns-query"
    ]
  };

  config.tun = {
    ...(config.tun || {}),
    "auto-route": true,
    "auto-detect-interface": true
  };

  config.sniffer = {
    enable: true,
    "force-dns-mapping": true,
    "parse-pure-ip": true,
    "override-destination": false,
    sniff: {
      TLS: { ports: [443, 8443] },
      HTTP: { ports: [80, "8080-8880"] },
      QUIC: { ports: [443, 8443] }
    },
    "force-domain": [],
    "skip-domain": ["Mijia Cloud", "+.oray.com"]
  };

  config["proxy-groups"] = [
    {
      name: "🔀 节点选择",
      type: "select",
      proxies: [...preferredNodes, "⚡ 自动选择", ...regionalNames, "DIRECT"]
    },
    {
      name: "⚡ 自动选择",
      type: "select",
      // custom: 手动确定自动选择的地区，不根据延迟在不同地区间跳转。
      proxies: regionalNames.length ? regionalNames : [preferredNodes[0]]
    },
    ...regions.map((region) => ({
      ...HEALTH_CHECK,
      name: region.name,
      type: "url-test",
      tolerance: 50,
      proxies: region.nodes
    })),
    // custom: 微信和 QQ 共用策略，保留各自规则集便于维护。
    { name: "☁️ 雨云", type: "select", proxies: unique(["DIRECT", ...common]) },
    { name: "💬 微信/QQ", type: "select", proxies: common },
    { name: "🎵 网易云", type: "select", proxies: common },
    { name: "📺 哔哩哔哩", type: "select", proxies: common },
    { name: "✈️ Telegram", type: "select", proxies: common },
    { name: "🌐 海外媒体", type: "select", proxies: common },
    { name: "🪟 Microsoft", type: "select", proxies: common },
    { name: "🤖 AI", type: "select", proxies: aiChoices },
    { name: "🛡️ 广告拦截", type: "select", proxies: ["REJECT", "🔀 节点选择"] },
    { name: "🎯 兜底", type: "select", proxies: common }
  ];

  config.rules = [
    // custom: 用户指定雨云根域及全部子域名直连，优先于业务和国内代理规则。
    "RULE-SET,Rainyun,☁️ 雨云",
    // custom: 局域网优先，避免进程规则把内网连接送入代理。
    "RULE-SET,Lan,DIRECT",
    "RULE-SET,Advertising,🛡️ 广告拦截",
    "RULE-SET,WeChat,💬 微信/QQ",
    "RULE-SET,QQ,💬 微信/QQ",
    "RULE-SET,NetEaseMusic,🎵 网易云",
    // custom: 抖音网页应用按域名直连，独立于哔哩哔哩组选择和旧版规则缓存。
    // custom: 已观察的共享资源主机优先直连，不匹配整个字节域名。
    "DOMAIN,p-pc-weboff.byteimg.com,DIRECT",
    "DOMAIN,lf-dy-gr-sourcecdn.bytegecko.com,DIRECT",
    "DOMAIN,lf-normal-gr-sourcecdn.bytegecko.com,DIRECT",
    "DOMAIN,lf-webcast-gr-sourcecdn.bytegecko.com,DIRECT",
    "DOMAIN,lf3-short.ibytedapm.com,DIRECT",
    "DOMAIN,mssdk.bytedance.com,DIRECT",
    "DOMAIN-SUFFIX,douyin.com,DIRECT",
    "DOMAIN-SUFFIX,douyincdn.com,DIRECT",
    "DOMAIN-SUFFIX,douyinvod.com,DIRECT",
    "DOMAIN-SUFFIX,douyinpic.com,DIRECT",
    "DOMAIN-SUFFIX,douyinstatic.com,DIRECT",
    "DOMAIN-SUFFIX,douyinliving.com,DIRECT",
    "DOMAIN-SUFFIX,idouyinvod.com,DIRECT",
    "DOMAIN-SUFFIX,idouyinpic.com,DIRECT",
    "DOMAIN-SUFFIX,idouyinstatic.com,DIRECT",
    "DOMAIN-SUFFIX,idouyinliving.com,DIRECT",
    "RULE-SET,BiliBili,📺 哔哩哔哩",
    "RULE-SET,Telegram,✈️ Telegram",
    "RULE-SET,GlobalAI,🤖 AI",
    "RULE-SET,GlobalSocialMedia,🌐 海外媒体",
    "RULE-SET,Microsoft,🪟 Microsoft",
    "RULE-SET,Apple,🔀 节点选择",
    "RULE-SET,Google,🔀 节点选择",
    "RULE-SET,ChinaMax,🔀 节点选择",
    "GEOIP,CN,🔀 节点选择,no-resolve",
    "RULE-SET,Global,🔀 节点选择",
    "MATCH,🎯 兜底"
  ];

  const customRules = {
    Rainyun: "Rainyun_All_Classical.yaml",
    Lan: "Lan_All_Classical.yaml",
    QQ: "QQ_All_Classical.yaml",
    WeChat: "WeChat_All_Classical.yaml",
    BiliBili: "BiliBili_All_Classical.yaml",
    NetEaseMusic: "NetEaseMusic_All_Classical.yaml",
    Telegram: "Telegram_All_Classical.yaml",
    GlobalSocialMedia: "GlobalSocialMedia_All_Classical.yaml",
    Microsoft: "Microsoft_All_Classical.yaml",
    GlobalAI: "GlobalAI_All_Classical.yaml",
    Advertising: "Advertising_Block_All_Classical.yaml"
  };

  const upstreamRules = {
    Apple: "Apple/Apple_Classical_No_Resolve.yaml",
    Google: "Google/Google_No_Resolve.yaml",
    ChinaMax: "ChinaMax/ChinaMax_Classical_No_Resolve.yaml",
    Global: "Global/Global_Classical_No_Resolve.yaml"
  };

  const customProviders = Object.fromEntries(
    Object.entries(customRules).map(([name, file]) => [
      name,
      {
        ...RULE_BASE,
        url: RULE_REPO + file,
        path: "./ruleset/" + name + ".yaml"
      }
    ])
  );

  const upstreamProviders = Object.fromEntries(
    Object.entries(upstreamRules).map(([name, path]) => [
      name,
      {
        ...RULE_BASE,
        url: "https://cdn.jsdelivr.net/gh/blackmatrix7/ios_rule_script@master/rule/Clash/" + path,
        path: "./ruleset/" + name + ".yaml"
      }
    ])
  );

  config["rule-providers"] = { ...customProviders, ...upstreamProviders };
  return config;
}

