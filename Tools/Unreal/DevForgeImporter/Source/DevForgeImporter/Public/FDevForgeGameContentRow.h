#pragma once

#include "CoreMinimal.h"
#include "Engine/DataTable.h"
#include "FDevForgeGameContentRow.generated.h"

class UTexture2D;

USTRUCT(BlueprintType)
struct DEVFORGEIMPORTER_API FDevForgeGameContentRow : public FTableRowBase
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString DevForgeId;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ProjectId;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ContentType;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Subtype;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Rarity;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Description;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Damage = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float AttackSpeed = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Range = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Weight = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Defense = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float PhysicalResistance = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float MagicResistance = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float CriticalChance = 0.0f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredLevel = 0;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredStrength = 0;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredDexterity = 0;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredIntelligence = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Materials;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Colors;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString VisualDetails;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ModelAssetId;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ImageAssetId;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString GenerationBaseImageAssetId;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString AssetFolder;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge|Assets") TSoftObjectPtr<UObject> ModelAsset;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge|Assets") TSoftObjectPtr<UTexture2D> ImageAsset;
    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge|Assets") TSoftObjectPtr<UTexture2D> GenerationBaseImageAsset;
};
