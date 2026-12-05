import java.io.File

plugins {
    // Kotlin support is built into Android Gradle Plugin 9; no Kotlin plugin here.
    id("com.android.application")
}

android {
    namespace = "dev.browser.app"
    compileSdk = 37
    compileSdkMinor = 1

    defaultConfig {
        applicationId = "dev.browser.app"
        minSdk = 26          // java.time, java.util.Base64 and adaptive icons
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        // English only: fewer strings and resources in the APK.
        androidResources.localeFilters += "en"
    }

    // One universal APK: the app has no native code, so per-CPU splits would only produce identical files.

    // Release signing. Set these (environment or gradle.properties) to sign with your own key:
    //   PAPER_KEYSTORE (path to the .jks), PAPER_KEYSTORE_PASSWORD, PAPER_KEY_ALIAS, PAPER_KEY_PASSWORD
    // Without them the build falls back to the debug key, so local builds still work.
    fun setting(name: String): String? = System.getenv(name) ?: providers.gradleProperty(name).orNull
    signingConfigs {
        val keystorePath = setting("PAPER_KEYSTORE") ?: rootProject.file("paper.jks").absolutePath
        val ksFile = File(keystorePath)
        if (ksFile.exists()) {
            val storePass = setting("PAPER_KEYSTORE_PASSWORD")
            val keyPass = setting("PAPER_KEY_PASSWORD")
            // Only define the release config when real credentials are supplied;
            // otherwise the build falls back to the debug key below.
            if (storePass != null && keyPass != null) {
                create("release") {
                    storeFile = ksFile
                    storePassword = storePass
                    keyAlias = setting("PAPER_KEY_ALIAS") ?: "paper"
                    keyPassword = keyPass
                }
            }
        }
    }

    // Minified and shrunk release build for maximum stability and minimal size
    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        // Debug builds are not shrunk: they build faster and are easier to debug.
        debug {
            isMinifyEnabled = false
            isShrinkResources = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { buildConfig = true }

    packaging {
        resources {
            excludes += listOf(
                "/META-INF/{AL2.0,LGPL2.1}", "/META-INF/*.version", "/kotlin/**",
                "DebugProbesKt.bin", "kotlin-tooling-metadata.json"
            )
        }
    }

    // Lint warnings must never stop a build.
    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }

    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }
}

dependencies {
    // The activity, its Back button handling and the file picker; brings androidx.core (insets, notifications).
    implementation("androidx.activity:activity-ktx:1.13.0")
    // Document-start scripts for the privacy layer (Apache-2.0).
    implementation("androidx.webkit:webkit:1.14.0")
    // Downloads and search suggestions: resume, redirects and TLS on older devices (Apache-2.0).
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}

// Copy finished APKs to <project>/output/ so they are easy to find and ignored by git.
val apkDir = layout.buildDirectory.dir("outputs/apk")
val outputDir = rootProject.layout.projectDirectory.dir("output")
val distDir = rootProject.layout.projectDirectory.dir("dist")
tasks.matching { it.name == "assembleDebug" || it.name == "assembleRelease" }.configureEach {
    doLast {
        val out = outputDir.asFile
        out.mkdirs()
        distDir.asFile.mkdirs()
        apkDir.get().asFile.walkTopDown().filter { it.isFile && it.extension == "apk" }
            .forEach {
                it.copyTo(File(out, it.name), overwrite = true)
                it.copyTo(File(distDir.asFile, it.name), overwrite = true)
            }
    }
}
