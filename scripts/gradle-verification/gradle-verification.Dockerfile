# Linux Android build image, shared by the Gradle dependency-verification run
# (gradle-verification-inner.sh) and the reproducible release build
# (android-release-inner.sh). Linux matches the EAS builders: AGP resolves aapt2
# per host OS, so metadata written on Windows or macOS would lack the linux
# aapt2 entry EAS needs.
# Bump the pins together with Node (eas.json build.base.node), the JDK the RN
# template targets, and the SDK levels in react-native/gradle/libs.versions.toml.
# The JDK comes from a digest-pinned image rather than apt, so the compiler that
# builds a release does not move with the Debian archive.
FROM eclipse-temurin:17-jdk-noble@sha256:949f170bd4338b600835a400bf17283653322896ea52aea0a0876d088632cd61 AS jdk

FROM node:24.22.3-bookworm@sha256:49f7adaf9f1574bc45c20ea317139b39a59d7e758d0e93745e112fd85cb42623

ARG CMDLINE_TOOLS_BUILD=13114758
ARG CMDLINE_TOOLS_SHA256=7ec965280a073311c339e571cd5de778b9975026cfcbe79f2b1cdcb1e15317ee
ARG ANDROID_PLATFORM=android-37.0
ARG ANDROID_BUILD_TOOLS=37.0.0
ARG ANDROID_NDK=27.1.12297006
ARG ANDROID_CMAKE=3.22.1

# jdk-17.0.21.1+2
COPY --from=jdk /opt/java/openjdk /opt/java/openjdk

ENV ANDROID_HOME=/opt/android-sdk \
    JAVA_HOME=/opt/java/openjdk \
    PATH=/opt/java/openjdk/bin:$PATH \
    GRADLE_OPTS="-Dorg.gradle.daemon=false" \
    CI=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends unzip \
 && rm -rf /var/lib/apt/lists/*

RUN curl -fsSLo /tmp/clt.zip "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS_BUILD}_latest.zip" \
 && echo "${CMDLINE_TOOLS_SHA256}  /tmp/clt.zip" | sha256sum -c - \
 && mkdir -p "$ANDROID_HOME/cmdline-tools" \
 && unzip -q /tmp/clt.zip -d "$ANDROID_HOME/cmdline-tools" \
 && mv "$ANDROID_HOME/cmdline-tools/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest" \
 && rm /tmp/clt.zip \
 && yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null \
 && "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" \
      "platform-tools" "platforms;${ANDROID_PLATFORM}" "build-tools;${ANDROID_BUILD_TOOLS}" \
      "ndk;${ANDROID_NDK}" "cmake;${ANDROID_CMAKE}" >/dev/null

COPY gradle-verification-inner.sh android-release-inner.sh /usr/local/bin/

# SF-0037: the build runs unprivileged. The wrapper scripts start the container
# with the calling user's uid:gid (--user), so the mounted /out stays writable by
# that user on a Linux host; the home, work and SDK directories are therefore
# writable by any uid (the build installs SDK parts that are still missing).
RUN mkdir -p /w /home/builder \
 && chmod 1777 /w /home/builder \
 && chmod -R a+rwX "$ANDROID_HOME"
ENV HOME=/home/builder
USER node
WORKDIR /w
ENTRYPOINT ["bash", "/usr/local/bin/gradle-verification-inner.sh"]
