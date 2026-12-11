// shaders.js
// All the GLSL lives here so it is easy to compare the three passes:
//   depth   - renders the scene from the light, into the shadow map
//   lit     - the main pass: texture, directional light, ambient, specular, shadows, fog
//   unlit   - painted markings, lamps and number decals (no lighting maths)
//   sky     - a full screen gradient drawn behind everything

export const depthVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uLightViewProj;

void main() {
  // Nudge the vertex along its normal before projecting. Without this the
  // depth stored in the shadow map sits exactly on the surface it belongs to
  // and the surface shadows itself (the classic "shadow acne" stripes).
  vec3 pushed = aPosition + aNormal * 0.03;
  gl_Position = uLightViewProj * uModel * vec4(pushed, 1.0);
}`;

export const depthFragment = `#version 300 es
precision mediump float;
void main() {}`;

export const litVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform mat3 uNormalMat;

out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;
out vec4 vShadowCoord;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vNormal = uNormalMat * aNormal;
  vColor = aColor;
  vUV = aUV;
  vShadowCoord = uLightViewProj * world;
  gl_Position = uViewProj * world;
}`;

export const litFragment = `#version 300 es
precision highp float;

in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in vec2 vUV;
in vec4 vShadowCoord;

uniform vec3 uCameraPos;
uniform vec3 uLightDir;      // direction the light travels in
uniform vec3 uSunColor;
uniform vec3 uSkyColor;      // ambient from above
uniform vec3 uGroundColor;   // ambient bounce from below
uniform vec3 uFogColor;
uniform float uFogDensity;

uniform sampler2D uTexture;
uniform highp sampler2DShadow uShadowMap;
uniform float uUseTexture;
uniform float uTexRepeat;
uniform float uShininess;
uniform float uSpecular;
uniform float uShadowStrength;
uniform float uAlpha;

out vec4 fragColor;

float sampleShadow(vec4 lightSpace, float nDotL) {
  vec3 p = lightSpace.xyz / lightSpace.w;
  p = p * 0.5 + 0.5;
  // Outside the light's box there is no depth information, so treat it as lit.
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;

  // Slope scaled bias: surfaces nearly parallel to the light need more help.
  float bias = max(0.0014 * (1.0 - nDotL), 0.0004);
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));

  // 3x3 percentage closer filtering. One tap gives hard, aliased edges,
  // nine taps cost almost nothing and the edges of the barrier arms stop
  // crawling when the camera moves.
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(p.xy + vec2(float(x), float(y)) * texel, p.z - bias));
    }
  }
  return sum / 9.0;
}

void main() {
  vec3 base = vColor;
  if (uUseTexture > 0.5) {
    base *= texture(uTexture, vUV * uTexRepeat).rgb;
  }

  vec3 N = normalize(vNormal);
  vec3 L = normalize(-uLightDir);
  vec3 V = normalize(uCameraPos - vWorld);
  vec3 H = normalize(L + V);

  float nDotL = max(dot(N, L), 0.0);
  float shadow = mix(1.0, sampleShadow(vShadowCoord, nDotL), uShadowStrength);

  // Hemispherical ambient: sky colour on upward faces, bounce colour on
  // downward ones. Cheaper than a real GI solution and reads well on a scene
  // where almost everything is a flat slab.
  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambient = mix(uGroundColor, uSkyColor, hemi);

  float specular = pow(max(dot(N, H), 0.0), uShininess) * uSpecular;

  vec3 color = base * (ambient + uSunColor * nDotL * shadow);
  color += uSunColor * specular * shadow;

  float distance = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-uFogDensity * distance * distance);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));

  fragColor = vec4(color, uAlpha);
}`;

export const unlitVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProj;

out vec3 vColor;
out vec2 vUV;

void main() {
  vColor = aColor;
  vUV = aUV;
  gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}`;

export const unlitFragment = `#version 300 es
precision highp float;

in vec3 vColor;
in vec2 vUV;

uniform sampler2D uTexture;
uniform float uUseTexture;
uniform vec4 uTint;

out vec4 fragColor;

void main() {
  vec4 color = vec4(vColor, 1.0) * uTint;
  if (uUseTexture > 0.5) {
    vec4 texel = texture(uTexture, vUV);
    if (texel.a < 0.35) discard;
    color *= texel;
  }
  fragColor = color;
}`;

export const skyVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
out vec2 vUV;
void main() {
  vUV = aPosition.xy * 0.5 + 0.5;
  gl_Position = vec4(aPosition.xy, 1.0, 1.0);
}`;

export const skyFragment = `#version 300 es
precision highp float;

in vec2 vUV;

uniform vec3 uTopColor;
uniform vec3 uBottomColor;
uniform vec3 uHorizonColor;

out vec4 fragColor;

void main() {
  float t = vUV.y;
  vec3 color = mix(uBottomColor, uTopColor, smoothstep(0.0, 1.0, t));
  // A warm band right above the horizon, where the sun would be.
  float band = exp(-pow((t - 0.42) * 7.0, 2.0));
  color = mix(color, uHorizonColor, band * 0.75);
  fragColor = vec4(color, 1.0);
}`;
