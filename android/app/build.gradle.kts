plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// La versión la pone el workflow de GitHub (número de corrida). En local, 1.
val numeroVersion = (System.getenv("VERSION_CODE") ?: "1").toInt()

android {
    namespace = "ar.com.resortesnv.recordatorios"
    compileSdk = 35

    defaultConfig {
        applicationId = "ar.com.resortesnv.recordatorios"
        minSdk = 26
        targetSdk = 34
        versionCode = numeroVersion
        versionName = "1.$numeroVersion"
    }

    signingConfigs {
        create("release") {
            // El keystore llega como secreto de GitHub (ver .github/workflows/android.yml).
            val ruta = System.getenv("KEYSTORE_PATH")
            if (ruta != null) {
                storeFile = file(ruta)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (System.getenv("KEYSTORE_PATH") != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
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
    implementation("androidx.work:work-runtime-ktx:2.9.1")
}
