import { MATERIALS } from './material';

// 物質Bの増減に沿って頂点を動かし、隣接セルとの差から照明用の法線を求める。
export const surfaceVertex = `
uniform sampler2D field;
uniform vec2 cell;
uniform float relief;
uniform bool ring;
uniform bool knot;
uniform float meridian;
varying vec2 mirrorPlane;
varying vec2 planeNormal;
varying vec3 surfaceNormal;
varying vec2 fieldUv;

float displacement(vec2 p) {
  // 経度が集まる極・端面中心では変位をゼロにして穴を防ぐ。
  float fade = meridian > 0.0 ? smoothstep(0.0, 0.06, min(p.y, 1.0 - p.y)) : 1.0;
  return relief * fade * (texture2D(field, p).r - 0.5);
}

void main() {
  fieldUv = vec2(uv.x, 1.0 - uv.y);
  // 中央から成長する種をリングの手前上部に配置する。
  if (ring) fieldUv -= vec2(0.32, 0.25);
  vec2 du = vec2(cell.x, 0.0);
  vec2 dv = vec2(0.0, cell.y);
  vec2 slope = vec2(
    displacement(fieldUv + du) - displacement(fieldUv - du),
    displacement(fieldUv - dv) - displacement(fieldUv + dv)
  ) / (2.0 * cell);

  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec2 span = vec2(1.55);
  if (ring) {
    tangent = normalize(vec3(-position.y, position.x, 0.0));
    span = 6.283185 * vec2(length(position.xy), 0.28);
  } else if (knot) {
    // (2,3)トーラス結び目の中心線の微分から、管に沿う接線を求める。
    float a = uv.x * 6.283185;
    vec3 radial = vec3(cos(2.0*a), sin(2.0*a), 0.0);
    vec3 around = vec3(-radial.y, radial.x, 0.0);
    vec3 velocity = (4.0 + 2.0*cos(3.0*a)) * around
      - 3.0*sin(3.0*a) * radial + vec3(0.0, 0.0, 3.0*cos(3.0*a));
    tangent = normalize(velocity);
    span = 6.283185 * vec2(0.28 * length(velocity), 0.145);
  } else if (meridian > 0.0) {
    float a = uv.x * 6.283185;
    tangent = vec3(sin(a), 0.0, cos(a));
    span = vec2(6.283185 * max(0.12, length(position.xz)), meridian);
  }
  vec3 bitangent = cross(normal, tangent);
  slope /= span;
  surfaceNormal = normalMatrix * normalize(normal - tangent * slope.x - bitangent * slope.y);
  vec3 point = position + normal * displacement(fieldUv);
  // 平面では正射影の反射方向だけだと一色になるため、視点から見た座標も使う。
  mirrorPlane = (modelViewMatrix * vec4(point, 1.0)).xy;
  planeNormal = (normalMatrix * normal).xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
}
`;

export const surfaceFragment = `
uniform sampler2D field;
uniform vec3 backgroundColor;
uniform vec3 materialColor;
uniform int styleId;
uniform float rough, metal, emission, direction, strength;
uniform sampler2D reflectionMap;
uniform vec2 reflectionScale;
uniform float reflectionStrength, reflectionBlur;
uniform bool ring, knot;
uniform float meridian;
varying vec2 mirrorPlane;
varying vec2 planeNormal;
varying vec3 surfaceNormal;
varying vec2 fieldUv;

void main() {
  vec3 n = normalize(surfaceNormal);
  float b = texture2D(field, fieldUv).r;
  vec3 pigment = mix(backgroundColor, materialColor, b);
  vec3 key = normalize(vec3(cos(direction), sin(direction), 0.68));
  vec3 eye = vec3(0.0, 0.0, 1.0);
  float diffuse = max(0.0, dot(n, key));
  float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
  float exponent = mix(4.0, 198.0, pow(1.0 - rough, 2.0));
  float specular = pow(max(0.0, dot(n, normalize(key + eye))), exponent);
  vec3 reflected = reflect(-eye, n);
  vec3 edge = vec3(0.12, 0.18, 0.22);
  float gloss = 0.8;
  float glass = 0.0;

  if (styleId == ${MATERIALS.indexOf('Matte')}) {
    gloss = 0.14;
  } else if (styleId == ${MATERIALS.indexOf('Ceramic')}) {
    gloss = 1.24;
    pigment += 0.045;
  } else if (styleId == ${MATERIALS.indexOf('Glass')}) {
    pigment *= 0.24 + rim * 2.0;
    edge = vec3(0.4, 0.72, 0.89);
    gloss = 1.35;
    glass = 0.58;
  } else if (styleId == ${MATERIALS.indexOf('Rubber')}) {
    pigment *= 0.46;
    gloss = 0.35;
    edge *= 0.26;
  } else if (styleId == ${MATERIALS.indexOf('Stone')}) {
    vec2 p = floor(fieldUv * 520.0);
    float grain = fract(sin(dot(p, vec2(12.9898, 78.233))) * 4375.5453);
    pigment = mix(pigment, vec3(dot(pigment, vec3(0.33))), 0.46) * (0.43 + grain * 1.1);
    gloss = 0.24;
  } else if (styleId == ${MATERIALS.indexOf('Neon')}) {
    pigment *= 0.18 + 0.92 * b;
    edge = materialColor * 0.65;
  } else if (styleId == ${MATERIALS.indexOf('Iridescent')}) {
    float shift = (1.0 - n.z) * 5.0 + reflected.y * 1.15 + b * 2.3;
    vec3 film = 0.52 + 0.48 * cos(shift + vec3(2.1, 4.3, 5.9));
    pigment = mix(pigment, film * film * (0.04 + 0.86 * b), 0.35);
    edge = film * 0.73;
  }

  vec3 lit = pigment * (0.2 + strength * (0.96 * diffuse + 0.08 * n.y)) * (1.0 - metal * 0.58);
  vec3 shine = mix(vec3(1.0), pigment, metal * 0.81) * specular * gloss;
  // 環境画像を読み込まず、反射方向から帯状のハイライトを作る。
  if (metal > 0.0 || glass > 0.0) {
    float band = dot(reflected, normalize(vec3(0.32, 0.9, -0.3)));
    float studio = pow(abs(band), mix(22.0, 3.0, rough)) + 0.6 * smoothstep(0.55, 0.6, reflected.x);
    shine += studio * (metal * (pigment + 0.15) * 1.74 + glass);
  }
  lit += strength * (shine * (1.0 - rough) + edge * rim);
  if (reflectionStrength > 0.0) {
    // 曲面では法線による球面マッピング、Terrainでは平面の位置に起伏を加える。
    vec2 offset = (ring || knot || meridian > 0.0)
      ? n.xy * 0.46 + mirrorPlane * 0.04
      : mirrorPlane * 0.52 + (n.xy - planeNormal) * 0.33;
    vec2 uv = clamp(offset, -0.5, 0.5) * reflectionScale + 0.5;
    float softness = reflectionBlur + (1.0 - reflectionBlur) * rough * rough * 0.65;
    vec3 live = sRGBTransferEOTF(textureLod(reflectionMap, uv, 6.0 * softness)).rgb;
    float visibility = mix(0.52, 1.0, max(metal, glass)) * (1.0 - 0.82 * rough);
    vec3 tint = mix(vec3(1.0), pigment, metal * 0.26);
    lit = mix(lit, live * tint, reflectionStrength * visibility);
  }
  lit += emission * (pigment * 0.88 + materialColor * b * b * 0.62);
  gl_FragColor = vec4(max(vec3(0.0), lit), 1.0);
  #include <colorspace_fragment>
}
`;
