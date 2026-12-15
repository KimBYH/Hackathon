package com.example.coordi.analysis;

import com.example.coordi.analysis.dto.AnalysisResponse;
import com.example.coordi.analysis.dto.AnalysisSummaryResponse;
import com.example.coordi.analysis.dto.AvatarAnalysisRequest;
import com.example.coordi.analysis.dto.GeneratedImageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.example.coordi.common.ErrorResponse;
import com.example.coordi.config.OpenApiConfig;
import com.example.coordi.user.AuthUser;
import com.example.coordi.user.User;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;

import java.util.List;
import java.util.UUID;

@Tag(name = "Analyses")
@SecurityRequirement(name = OpenApiConfig.BEARER)
@ApiResponse(responseCode = "401", description = "UNAUTHORIZED: 토큰이 없거나 틀림", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
@RestController
@RequestMapping("/api/analyses")
@RequiredArgsConstructor
public class AnalysisController {

    private final AnalysisService analysisService;

    @Operation(summary = "분석 요청", description = "전신(필수)·얼굴(선택) 사진(JPEG/PNG, 2MB 이하)을 분석해 코디 3세트를 반환한다.")
    @ApiResponse(responseCode = "201", description = "분석 성공")
    @ApiResponse(responseCode = "400", description = "BAD_REQUEST", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "UNAUTHORIZED", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "422", description = "INVALID_PHOTO (message = FastAPI reason)", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "502", description = "AI_PARSE_FAILED", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "503", description = "AI_UNAVAILABLE", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "504", description = "AI_TIMEOUT", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public AnalysisResponse create(
            @Parameter(hidden = true) @AuthUser User user,
            @RequestPart("bodyImage") MultipartFile bodyImage,
            @RequestPart(value = "faceImage", required = false) MultipartFile faceImage,
            @Parameter(description = "work | date | weekend | daily | wedding(하객룩)")
            @RequestParam("occasion") String occasion,
            @Parameter(description = "쉼표 구분, 0~3개 (비우면 AI 추천): minimal,casual,street,hiphop,amekaji,preppy,classic,dandy,sporty,gorpcore,feminine,vintage")
            @RequestParam(value = "stylePrefs", required = false) String stylePrefs,
            @Parameter(description = "체형 고민 (선택): legs | shoulder | belly | skinny | height | none")
            @RequestParam(value = "bodyConcern", required = false) String bodyConcern,
            @Parameter(description = "체감 기온 °C (선택, -30~45)")
            @RequestParam(value = "feelsLikeC", required = false) String feelsLikeC,
            @RequestParam(value = "weightKg", required = false) String weightKg) {
        return analysisService.create(user, bodyImage, faceImage, occasion, stylePrefs, bodyConcern, feelsLikeC,
                weightKg);
    }

    @Operation(summary = "내 분석 기록", description = "최신순 20개. thumbnailUrl은 2분짜리 signed URL")
    @GetMapping
    public List<AnalysisSummaryResponse> list(
            @Parameter(hidden = true) @AuthUser User user) {
        return analysisService.list(user);
    }

    @Operation(summary = "분석 상세", description = "다른 사용자의 기록이면 404 NOT_FOUND")
    @ApiResponse(responseCode = "200", description = "성공")
    @ApiResponse(responseCode = "404", description = "NOT_FOUND", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @GetMapping("/{id}")
    public AnalysisResponse get(
            @Parameter(hidden = true) @AuthUser User user,
            @PathVariable("id") UUID analysisId) {
        return analysisService.get(user, analysisId);
    }

    @Operation(summary = "분석 삭제", description = "Storage 사진과 DB 행을 함께 삭제한다.")
    @ApiResponse(responseCode = "204", description = "삭제됨")
    @ApiResponse(responseCode = "404", description = "NOT_FOUND", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @Parameter(hidden = true) @AuthUser User user,
            @PathVariable("id") UUID analysisId) {
        analysisService.delete(user, analysisId);
    }

    @Operation(summary = "아바타 분석 (사진 없이)",
            description = "'가상의 나'(체형·피부 톤)와 사용자 프로필의 성별·키로 분석해 코디 3세트를 반환한다. 프로필에 키가 없으면 400.")
    @ApiResponse(responseCode = "201", description = "분석 성공 (source=avatar, bodyImageUrl=null)")
    @ApiResponse(responseCode = "400", description = "BAD_REQUEST", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "502", description = "AI_PARSE_FAILED", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "504", description = "AI_TIMEOUT", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @PostMapping(value = "/avatar", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public AnalysisResponse createAvatar(
            @Parameter(hidden = true) @AuthUser User user,
            @RequestBody AvatarAnalysisRequest request) {
        return analysisService.createAvatar(user, request);
    }

    @Operation(summary = "코디 이미지 생성",
            description = "코디 세트(index 0~2)의 아이템으로 옷만 놓은 이미지를 만든다. 이미 있으면 다시 만들지 않는다(regenerate=true면 새로). 10~20초 걸린다.")
    @ApiResponse(responseCode = "200", description = "imageUrl은 2분짜리 signed URL")
    @ApiResponse(responseCode = "404", description = "NOT_FOUND", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "502", description = "IMAGE_FAILED", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "504", description = "AI_TIMEOUT", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @PostMapping("/{id}/outfits/{index}/image")
    public GeneratedImageResponse outfitImage(
            @Parameter(hidden = true) @AuthUser User user,
            @PathVariable("id") UUID analysisId,
            @PathVariable("index") int index,
            @RequestParam(value = "regenerate", defaultValue = "false") boolean regenerate) {
        return analysisService.generateImage(user, analysisId, index, AnalysisService.KIND_OUTFIT, regenerate);
    }

    @Operation(summary = "가상 피팅",
            description = "이 분석의 전신 사진에 코디 세트(index 0~2)를 입힌 이미지를 만든다. 아바타 분석이면 400. 이미 있으면 다시 만들지 않는다.")
    @ApiResponse(responseCode = "200", description = "imageUrl은 2분짜리 signed URL")
    @ApiResponse(responseCode = "400", description = "BAD_REQUEST (아바타 분석)", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "404", description = "NOT_FOUND", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "502", description = "IMAGE_FAILED", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @ApiResponse(responseCode = "504", description = "AI_TIMEOUT", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    @PostMapping("/{id}/outfits/{index}/fitting")
    public GeneratedImageResponse fitting(
            @Parameter(hidden = true) @AuthUser User user,
            @PathVariable("id") UUID analysisId,
            @PathVariable("index") int index,
            @RequestParam(value = "regenerate", defaultValue = "false") boolean regenerate) {
        return analysisService.generateImage(user, analysisId, index, AnalysisService.KIND_FITTING, regenerate);
    }
}
