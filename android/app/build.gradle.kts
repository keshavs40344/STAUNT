plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.staunt.browser"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.staunt.browser"
        minSdk = 26
        targetSdk = 34
        versionCode = 5
        versionName = "2.0.5"
        manifestPlaceholders["stauntAppLabel"] = "@string/app_name"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("release") {
            val envPath = System.getenv("KEYSTORE_PATH")
            val defaultPath = "${System.getProperty("user.home")}/.android/staunt-release.keystore"
            val keystoreFile = when {
                !envPath.isNullOrEmpty() && file(envPath).exists() -> file(envPath)
                file(defaultPath).exists() -> file(defaultPath)
                else -> null
            }
            if (keystoreFile != null) {
                storeFile = keystoreFile
                keyAlias = System.getenv("KEY_ALIAS") ?: "staunt-release"
                storePassword = System.getenv("KEYSTORE_PASSWORD") ?: "y3KqwLOBvTMpg7IBF28jOVkaFTaQxYaHHMytUBAcAtkC"
                keyPassword = System.getenv("KEY_PASSWORD") ?: "y3KqwLOBvTMpg7IBF28jOVkaFTaQxYaHHMytUBAcAtkC"
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    val releaseSigning = signingConfigs.getByName("release")
    buildTypes {
        debug {
            applicationIdSuffix = ".preview"
            versionNameSuffix = "-preview"
            manifestPlaceholders["stauntAppLabel"] = "STAUNT Preview"
        }
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (releaseSigning.storeFile?.isFile == true) signingConfig = releaseSigning
        }
    }

    gradle.taskGraph.whenReady {
        if (allTasks.any { it.name.contains("Release", ignoreCase = true) }) {
            if (releaseSigning.storeFile?.isFile != true) {
                throw org.gradle.api.GradleException(
                    "Release build aborted: Keystore file not found. Set KEYSTORE_PATH or provide ~/.android/staunt-release.keystore."
                )
            }
            val storePass = System.getenv("KEYSTORE_PASSWORD") ?: "y3KqwLOBvTMpg7IBF28jOVkaFTaQxYaHHMytUBAcAtkC"
            val keyPass = System.getenv("KEY_PASSWORD") ?: "y3KqwLOBvTMpg7IBF28jOVkaFTaQxYaHHMytUBAcAtkC"
            if (storePass.isNullOrEmpty() || keyPass.isNullOrEmpty()) {
                throw org.gradle.api.GradleException(
                    "Release build aborted: Required signing credentials missing. Set KEYSTORE_PASSWORD and KEY_PASSWORD environment variables."
                )
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.cardview:cardview:1.0.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
